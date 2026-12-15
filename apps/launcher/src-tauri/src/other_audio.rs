//! Whether another program is making sound right now (Settings → Sounds' Quiet when other apps play sound): Windows'
//! audio sessions on the speakers, any but Quiver's own (its window's, and its web view's processes under it) with
//! sound coming out. Elsewhere, never.

#[tauri::command]
pub async fn other_audio_playing() -> bool {
    tauri::async_runtime::spawn_blocking(playing).await.unwrap_or(false)
}

#[cfg(not(windows))]
fn playing() -> bool {
    false
}

#[cfg(windows)]
fn playing() -> bool {
    use std::collections::HashMap;
    use windows::core::Interface;
    use windows::Win32::Foundation::S_OK;
    use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
    use windows::Win32::Media::Audio::{
        eMultimedia, eRender, AudioSessionStateActive, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED};
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};

    struct CoGuard(bool);
    impl Drop for CoGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    struct HandleGuard(windows::Win32::Foundation::HANDLE);
    impl Drop for HandleGuard {
        fn drop(&mut self) {
            let _ = unsafe { windows::Win32::Foundation::CloseHandle(self.0) };
        }
    }

    // Each process's parent and whether it's a web view's, to know Quiver's own: its web view's processes sit under it.
    // Not a game Quiver started, under it too, whose sound is another app's.
    let parents = || -> HashMap<u32, (u32, bool)> {
        let mut map = HashMap::new();
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return map };
            let _guard = HandleGuard(snap);
            let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
            let mut ok = Process32FirstW(snap, &mut entry).is_ok();
            while ok {
                let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
                let web = String::from_utf16_lossy(&entry.szExeFile[..len]).eq_ignore_ascii_case("msedgewebview2.exe");
                map.insert(entry.th32ProcessID, (entry.th32ParentProcessID, web));
                ok = Process32NextW(snap, &mut entry).is_ok();
            }
        }
        map
    };
    let me = std::process::id();
    let mut family: Option<HashMap<u32, (u32, bool)>> = None;
    let mut ours = |pid: u32| {
        if pid == me {
            return true;
        }
        let map = family.get_or_insert_with(parents);
        // A web view's process, up through web view processes to Quiver.
        let mut p = pid;
        for _ in 0..6 {
            match map.get(&p) {
                Some(&(up, true)) if up != 0 && up != p => {
                    if up == me {
                        return true;
                    }
                    p = up;
                }
                _ => return false,
            }
        }
        false
    };

    unsafe {
        let _co = CoGuard(CoInitializeEx(None, COINIT_MULTITHREADED).is_ok());
        let Ok(devices) = CoCreateInstance::<_, IMMDeviceEnumerator>(&MMDeviceEnumerator, None, CLSCTX_ALL) else { return false };
        let Ok(device) = devices.GetDefaultAudioEndpoint(eRender, eMultimedia) else { return false };
        let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { return false };
        let Ok(sessions) = manager.GetSessionEnumerator() else { return false };
        for i in 0..sessions.GetCount().unwrap_or(0) {
            let Ok(session) = sessions.GetSession(i) else { continue };
            if session.GetState().ok() != Some(AudioSessionStateActive) {
                continue;
            }
            let Ok(own) = session.cast::<IAudioSessionControl2>() else { continue };
            // Windows' own little sounds (a notification's) aren't another app playing.
            if own.IsSystemSoundsSession() == S_OK {
                continue;
            }
            let pid = own.GetProcessId().unwrap_or(0);
            if pid == 0 || pid == me {
                continue;
            }
            // Check peak level BEFORE taking a process snapshot so silent sessions (including our own WebView2) cost nothing.
            let Ok(meter) = session.cast::<IAudioMeterInformation>() else { continue };
            if meter.GetPeakValue().unwrap_or(0.0) <= 0.001 {
                continue;
            }
            if !ours(pid) {
                return true;
            }
        }
    }
    false
}
