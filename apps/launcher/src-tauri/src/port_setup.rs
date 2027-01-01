//! The setup file some ports ship for other launchers (a JSON file with `"format": 1`): in the app's folder, next to
//! its program, or else as the port's repository holds it (the catalog's `/apps/{slug}/setup-file`). The catalog's
//! own setup (setupFiles, start programs, saves) comes first; from this file Quiver takes only what the catalog can't
//! say: the arguments and environment the port's program starts with. The player's copies are left to the catalog's
//! setupFiles (own_copy.rs), so an argument that carries one is never passed from here.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};

/// The file's name, at the top of the app's folder.
pub const FILE: &str = "recomplauncher.json";
/// Where the file's `{data}` is: everything the port writes, inside its folder.
pub const DATA: &str = "recompdata";
/// Bigger than any real one.
const LIMIT: u64 = 1 << 20;

#[derive(Deserialize, Default, Debug)]
pub struct Manifest {
    #[serde(default)]
    format: Option<u32>,
    #[serde(default)]
    start: Start,
    /// Exit codes (written as text) and what each means: a message for the player, or "ok" for a normal close.
    #[serde(default)]
    exit_codes: BTreeMap<String, String>,
    /// Its settings files, what the player can change in them, and their groups (port_config.rs), as written: read
    /// there one entry at a time, so one Quiver can't use doesn't cost the port its start words.
    #[serde(default)]
    pub config: serde_json::Value,
    #[serde(default)]
    pub settings: serde_json::Value,
    #[serde(default)]
    pub groups: serde_json::Value,
    /// The port's own setup step, run before the first start (from the player's copy, mostly): port_prepare.rs.
    #[serde(default)]
    pub prepare: serde_json::Value,
    /// What the player gives the port (`{input:<id>}`): its discs, packages and the like, each `optional` or not.
    #[serde(default)]
    pub inputs: serde_json::Value,
    /// The player's copy as older files write it, before `inputs`.
    #[serde(default)]
    pub game: serde_json::Value,
    /// Several games in one release (a pack) or one game from several consoles' copies (`edition_of`).
    #[serde(default)]
    pub games: serde_json::Value,
}

/// One raw game entry declared in `recomplauncher.json`'s `games[]`.
#[derive(Debug, Clone, PartialEq)]
pub struct PortGame {
    pub id: String,
    pub name: String,
    pub args: Vec<String>,
    pub inputs: Vec<String>,
    pub saves: Vec<String>,
    pub console: Option<String>,
    pub edition_of: Option<String>,
    pub title_id: Option<String>,
}

/// One console edition of a game (`edition_of` group, including its lead entry).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditionInfo {
    pub id: String,
    pub name: String,
    pub console: String,
    pub has_args: bool,
    pub inputs: Vec<String>,
    /// Those of `inputs` the game does without.
    pub optional_inputs: Vec<String>,
    pub saves: Vec<String>,
}

/// One playable game resolved from `recomplauncher.json`'s `games[]`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedGame {
    pub id: String,
    pub name: String,
    pub console: Option<String>,
    pub has_args: bool,
    pub inputs: Vec<String>,
    /// Those of `inputs` the game does without.
    pub optional_inputs: Vec<String>,
    pub saves: Vec<String>,
    /// Populated when this game has 2+ console editions (`edition_of`); empty otherwise.
    pub editions: Vec<EditionInfo>,
}

/// Classified `games[]` manifest structure exposed to the UI.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManifestGames {
    /// `"pack"` (2+ distinct games), `"editions"` (1 game with 2+ console editions), or `"single"`.
    pub kind: String,
    pub games: Vec<ResolvedGame>,
}

fn valid_game_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 16 && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
}

fn json_strings(v: Option<&serde_json::Value>) -> Vec<String> {
    v.and_then(|x| x.as_array()).into_iter().flatten().filter_map(|s| s.as_str().map(str::to_string)).collect()
}

fn json_text(v: &serde_json::Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)
}

/// Validated `games[]` entries from `recomplauncher.json`. Empty when fewer than 2 valid entries exist.
pub fn games(m: &Manifest) -> Vec<PortGame> {
    let Some(items) = m.games.as_array() else { return Vec::new() };
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for raw in items.iter().take(512) {
        let Some(id) = json_text(raw, "id").filter(|id| valid_game_id(id)) else { continue };
        let Some(name) = json_text(raw, "name") else { continue };
        if !seen.insert(id.clone()) {
            continue;
        }
        out.push(PortGame {
            id,
            name: name.chars().take(200).collect(),
            args: json_strings(raw.get("args")),
            inputs: json_strings(raw.get("inputs")),
            saves: json_strings(raw.get("saves")),
            console: json_text(raw, "console").map(|c| c.to_ascii_lowercase()),
            edition_of: json_text(raw, "edition_of").filter(|id| valid_game_id(id)),
            title_id: json_text(raw, "title_id"),
        });
    }
    if out.len() < 2 {
        return Vec::new();
    }
    out
}

/// Resolves `games[]` into a pack and/or console-edition groups according to the `recomplauncher.json` spec.
pub fn resolved_games(m: &Manifest) -> ManifestGames {
    let all = games(m);
    if all.len() < 2 {
        return ManifestGames { kind: "single".into(), games: Vec::new() };
    }
    let optional: HashSet<String> = crate::port_inputs::list(m).into_iter().filter(|i| i.optional).map(|i| i.id).collect();
    let optional_of = |g: &PortGame| g.inputs.iter().filter(|id| optional.contains(*id)).cloned().collect::<Vec<_>>();
    // Map lead candidates: entries without `edition_of`.
    let lead_consoles: BTreeMap<&str, Option<&str>> = all.iter().filter(|g| g.edition_of.is_none()).map(|g| (g.id.as_str(), g.console.as_deref())).collect();
    let mut editions_by_lead: BTreeMap<String, Vec<&PortGame>> = BTreeMap::new();
    let mut used_consoles: BTreeMap<String, HashSet<String>> = BTreeMap::new();
    for g in &all {
        if g.edition_of.is_none() {
            if let Some(c) = &g.console {
                used_consoles.entry(g.id.clone()).or_default().insert(c.clone());
            }
        }
    }
    let mut attached: HashSet<&str> = HashSet::new();
    for g in &all {
        let Some(lead_id) = g.edition_of.as_deref() else { continue };
        let Some(Some(_lead_console)) = lead_consoles.get(lead_id) else { continue };
        let Some(console) = g.console.as_deref() else { continue };
        let consoles = used_consoles.entry(lead_id.to_string()).or_default();
        if consoles.insert(console.to_string()) {
            editions_by_lead.entry(lead_id.to_string()).or_default().push(g);
            attached.insert(g.id.as_str());
        }
    }
    let mut resolved = Vec::new();
    for g in &all {
        if attached.contains(g.id.as_str()) {
            continue;
        }
        let mut editions = Vec::new();
        if let Some(others) = editions_by_lead.get(&g.id) {
            if let Some(lead_console) = &g.console {
                editions.push(EditionInfo {
                    id: g.id.clone(),
                    name: g.name.clone(),
                    console: lead_console.clone(),
                    has_args: !g.args.is_empty(),
                    inputs: g.inputs.clone(),
                    optional_inputs: optional_of(g),
                    saves: g.saves.clone(),
                });
                for e in others {
                    if let Some(c) = &e.console {
                        editions.push(EditionInfo {
                            id: e.id.clone(),
                            name: e.name.clone(),
                            console: c.clone(),
                            has_args: !e.args.is_empty(),
                            inputs: e.inputs.clone(),
                            optional_inputs: optional_of(e),
                            saves: e.saves.clone(),
                        });
                    }
                }
            }
        }
        resolved.push(ResolvedGame {
            id: g.id.clone(),
            name: g.name.clone(),
            console: g.console.clone(),
            has_args: !g.args.is_empty(),
            inputs: g.inputs.clone(),
            optional_inputs: optional_of(g),
            saves: g.saves.clone(),
            editions,
        });
    }
    let kind = if resolved.len() >= 2 {
        "pack"
    } else if resolved.first().is_some_and(|g| g.editions.len() >= 2) {
        "editions"
    } else {
        "single"
    };
    ManifestGames { kind: kind.into(), games: resolved }
}

/// Looks up one entry (a lead game or a console edition) in `games[]` by its `id`.
pub fn find_game(m: &Manifest, game_id: &str) -> Option<PortGame> {
    games(m).into_iter().find(|g| g.id == game_id)
}

/// All input ids referenced by any entry in `games[]`. Inputs outside this set are shared across every game.
pub fn claimed_input_ids(m: &Manifest) -> HashSet<String> {
    let mut claimed = HashSet::new();
    for g in games(m) {
        for id in g.inputs {
            claimed.insert(id);
        }
        for arg in &g.args {
            for id in named_input_placeholders(arg) {
                claimed.insert(id);
            }
        }
    }
    claimed
}

/// Extract `{input:<id>}` and `{game}` placeholder names from an argument string.
pub fn named_input_placeholders(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(open) = rest.find('{') {
        let Some(close_rel) = rest[open..].find('}') else { break };
        let name = &rest[open + 1..open + close_rel];
        if let Some(id) = name.strip_prefix("input:").filter(|id| !id.is_empty()) {
            out.push(id.to_string());
        } else if name == "game" {
            out.push("game".to_string());
        }
        rest = &rest[open + close_rel + 1..];
    }
    out
}

/// Input ids that apply to `game_id` (its own inputs + all inputs not claimed by any game in `games[]`).
/// Returns `None` when `m` has no `games[]` list or `game_id` is unset/unknown.
pub fn scoped_input_ids(m: &Manifest, game_id: Option<&str>, all_input_ids: &[String]) -> Option<Vec<String>> {
    let gid = game_id?;
    let game = find_game(m, gid)?;
    let claimed = claimed_input_ids(m);
    let mut own: HashSet<String> = game.inputs.into_iter().collect();
    for arg in &game.args {
        for id in named_input_placeholders(arg) {
            own.insert(id);
        }
    }
    let mut out = Vec::new();
    for id in all_input_ids {
        if own.contains(id) || !claimed.contains(id) {
            out.push(id.clone());
        }
    }
    // Include any input explicitly named by the game even if not in `all_input_ids`.
    for id in own {
        if !out.contains(&id) {
            out.push(id);
        }
    }
    Some(out)
}

fn fill_with_inputs(text: &str, app_dir: &Path, inputs: &BTreeMap<String, PathBuf>, windows: bool) -> Option<String> {
    let mut out = text.to_string();
    for id in named_input_placeholders(text) {
        let path = for_game(inputs.get(&id)?, windows);
        out = out.replace(&format!("{{input:{id}}}"), &path);
        if id == "game" {
            out = out.replace("{game}", &path);
        }
    }
    fill(&out, app_dir, windows)
}

/// Substitutes `game.args` for `game_id`, omitting any arg (and preceding bare flag) whose `{input:<id>}` isn't given.
pub fn game_args(m: &Manifest, game_id: &str, app_dir: &Path, inputs: &BTreeMap<String, PathBuf>, windows: bool) -> Vec<String> {
    let Some(game) = find_game(m, game_id) else { return Vec::new() };
    let mut out = Vec::new();
    let mut flag_before = false;
    for arg in &game.args {
        match fill_with_inputs(arg, app_dir, inputs, windows) {
            Some(filled) => {
                flag_before = arg.starts_with('-');
                out.push(filled);
            }
            None => {
                let alone = arg.starts_with('{') && arg.ends_with('}');
                if alone && flag_before && !named_input_placeholders(arg).is_empty() {
                    out.pop();
                }
                flag_before = false;
            }
        }
    }
    out
}

#[derive(Deserialize, Default, Debug)]
struct Start {
    #[serde(default, deserialize_with = "one_or_many")]
    program: Vec<String>,
    #[serde(default)]
    args: Vec<String>,
    #[serde(default)]
    env: BTreeMap<String, String>,
}

fn one_or_many<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<String>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Either {
        One(String),
        Many(Vec<String>),
    }
    Ok(match Either::deserialize(d)? {
        Either::One(s) => vec![s],
        Either::Many(v) => v,
    })
}

fn parse(text: &str) -> Option<Manifest> {
    serde_json::from_str::<Manifest>(text.trim_start_matches('\u{feff}')).ok().filter(|m| m.format == Some(1))
}

/// The app's own file when it ships one (it belongs to the version installed), else the catalog's.
pub fn read(app_dir: &Path, catalog: Option<&str>) -> Option<Manifest> {
    let path = app_dir.join(FILE);
    let own =
        std::fs::metadata(&path).ok().filter(|m| m.is_file() && m.len() <= LIMIT).and_then(|_| std::fs::read_to_string(&path).ok()).and_then(|t| parse(&t));
    own.or_else(|| catalog.and_then(parse))
}

/// What the port's program starts with: arguments, after the catalog's copies and before the player's own options,
/// and its environment.
#[derive(Debug, Default, PartialEq)]
pub struct Words {
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
}

/// The programs the file starts that are for `os` (a Windows build's `.exe`, `.bat` or `.cmd`; a Mac's `.app`; the rest
/// on Linux), as patterns for the catalog's preferred programs: after the catalog's own, they pick the port's program
/// from a folder that also holds its tools (ActRaiser Recompiled's `actraiser-builder.exe` beside
/// `ActRaiserRecompBuilder.exe`). Ones with a placeholder (`{install}/...`) are left out.
pub fn programs_for(m: &Manifest, os: &str) -> Vec<String> {
    let windows = |p: &str| [".exe", ".bat", ".cmd"].iter().any(|e| p.ends_with(e));
    m.start
        .program
        .iter()
        .map(|p| p.trim_start_matches("./").replace('\\', "/"))
        .filter(|p| !p.contains('{') && !p.contains('*') && !p.contains('?') && !p.contains('['))
        .filter(|p| {
            let p = p.to_lowercase();
            match os {
                "windows" => windows(&p),
                "macos" => p.ends_with(".app") || p.contains(".app/"),
                _ => !windows(&p) && !p.ends_with(".app"),
            }
        })
        .collect()
}

/// Whether `exe` is one of the programs the file starts: by its path in the app's folder, or its name. An AppImage
/// is renamed by downloads and updates, so any AppImage stands for one the file names.
pub fn starts(m: &Manifest, app_dir: &Path, exe: &Path) -> bool {
    let relative = exe.strip_prefix(app_dir).ok().map(|p| p.to_string_lossy().replace('\\', "/").to_lowercase());
    let name = exe.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    let appimage = name.ends_with(".appimage");
    m.start.program.iter().any(|p| {
        let p = p.trim_start_matches("./").replace('\\', "/").to_lowercase();
        let p_name = p.rsplit('/').next().unwrap_or(&p).to_string();
        relative.as_deref() == Some(p.as_str()) || p_name == name || (appimage && p.ends_with(".appimage"))
    })
}

/// A path for the game: through Wine or Proton, as Windows names a Linux path.
pub fn for_game(path: &Path, windows: bool) -> String {
    let text = path.to_string_lossy().into_owned();
    if windows && text.starts_with('/') {
        format!("Z:{}", text.replace('/', "\\"))
    } else {
        text
    }
}

/// The system's folders the file's places name, on this computer. None through Wine or Proton, whose Windows
/// folders are inside the prefix: an argument naming one is left out there.
pub fn place(name: &str, windows: bool) -> Option<PathBuf> {
    if windows {
        return None;
    }
    match name {
        "documents" => dirs::document_dir(),
        "home" => dirs::home_dir(),
        "local" => dirs::data_local_dir(),
        "config" if cfg!(windows) || cfg!(target_os = "macos") => dirs::data_dir(),
        "config" => dirs::config_dir(),
        _ => None,
    }
}

/// `text` with its places filled in; None when it names one Quiver can't give (a player's copy, or a place unknown).
pub fn fill(text: &str, app_dir: &Path, windows: bool) -> Option<String> {
    let mut out = String::new();
    let mut rest = text;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let close = rest[open..].find('}')? + open;
        let name = &rest[open + 1..close];
        let value = match name {
            "install" => for_game(app_dir, windows),
            "data" => for_game(&app_dir.join(DATA), windows),
            "pad" => "xbox".into(),
            _ => for_game(&place(name, windows)?, windows),
        };
        out.push_str(&value);
        rest = &rest[close + 1..];
    }
    out.push_str(rest);
    Some(out)
}

/// An argument that carries a player's copy: `{input:game}`, the older `{game}`, or one joined to its flag.
pub fn carries_copy(arg: &str) -> bool {
    arg.contains("{input:") || arg.contains("{game}")
}

/// What every program of a port with the file is started with, the game and its setup step: it's told a launcher
/// keeps it, so its own updater stays off, and where to write. Makes that folder, which the port may expect.
pub fn launcher_env(app_dir: &Path, windows: bool) -> Vec<(String, String)> {
    let data = app_dir.join(DATA);
    let _ = std::fs::create_dir_all(&data);
    vec![("RECOMPLAUNCHER".into(), "1".into()), ("RECOMPLAUNCHER_DATA".into(), for_game(&data, windows)), ("RECOMPLAUNCHER_MODE".into(), "desktop".into())]
}

/// The words for `exe`, when it's one of the programs the file starts (a settings tool the player picked isn't).
/// `windows`: it runs through Wine or Proton. Any other program
/// of the port's gets only `launcher_env`.
#[cfg(test)]
pub fn start_words(m: &Manifest, app_dir: &Path, exe: &Path, windows: bool, picks: &crate::port_config::Picks) -> Words {
    start_words_for_game(m, app_dir, exe, windows, picks, None, &BTreeMap::new())
}

/// Like `start_words`, additionally appending `games[game_id].args` (with `{input:<id>}` and path substitution)
/// when launching a specific game or edition of a multi-game/multi-edition port.
pub fn start_words_for_game(
    m: &Manifest,
    app_dir: &Path,
    exe: &Path,
    windows: bool,
    picks: &crate::port_config::Picks,
    game_id: Option<&str>,
    inputs: &BTreeMap<String, PathBuf>,
) -> Words {
    if !starts(m, app_dir, exe) {
        return Words { args: Vec::new(), env: launcher_env(app_dir, windows) };
    }
    let mut args = Vec::new();
    let given = &m.start.args;
    for (i, arg) in given.iter().enumerate() {
        // "--iso", "{input:game}": the flag goes with the copy the catalog passes.
        let next_is_copy = given.get(i + 1).is_some_and(|n| n.starts_with('{') && carries_copy(n) && n.ends_with('}'));
        if carries_copy(arg) || (arg.starts_with('-') && next_is_copy) {
            continue;
        }
        if let Some(filled) = fill(arg, app_dir, windows) {
            args.push(filled);
        }
    }
    // Per-game / per-edition launch arguments come directly after `start.args`.
    if let Some(gid) = game_id {
        args.extend(game_args(m, gid, app_dir, inputs, windows));
    }
    // Then the command-line settings the player picked on the Settings tab.
    args.extend(crate::port_config::picked_args(m, app_dir, windows, picks));
    let mut env: Vec<(String, String)> = m
        .start
        .env
        .iter()
        .filter(|(name, value)| crate::launch::env_ok(name) && !carries_copy(value))
        .filter_map(|(name, value)| fill(value, app_dir, windows).map(|v| (name.clone(), v)))
        .collect();
    env.extend(launcher_env(app_dir, windows));
    Words { args, env }
}

/// What tells a port Play was already pressed in a launcher, so it skips its own launcher window: an argument the
/// catalog's ports pass for that (`--play`, `--no-launcher`, `--skip-launcher`...), and, from the setup file's own
/// rules, `RECOMPLAUNCHER=1` (Metroid Dread Recomp's only sign). A value after one stays: `--play {install}/Game`
/// keeps its path.
fn skips_launcher(arg: &str) -> bool {
    let arg = arg.to_ascii_lowercase();
    matches!(
        arg.as_str(),
        "--play"
            | "play"
            | "--launch"
            | "--run"
            | "--boot"
            | "--direct"
            | "--no-launcher"
            | "--skip-launcher"
            | "--recomplauncher"
            | "--recomplauncher-play"
            | "--no-menu"
            | "--skip-menu"
            | "--show_start_screen=false"
            | "launcher.show=off"
    ) || arg.ends_with("-skip-launcher")
}

/// The words for opening the port's own launcher window first: the same, without what tells it to skip that window.
/// Where it keeps its files (`--data`, RECOMPLAUNCHER_DATA), the player's copies and the rest stay, so what its setup
/// step made and its saves are where Play has them.
pub fn with_own_launcher(words: Words) -> Words {
    let mut args = Vec::new();
    let mut skip_value = false;
    for (i, arg) in words.args.iter().enumerate() {
        if skip_value {
            skip_value = false;
            continue;
        }
        // `--set launcher.show=off`: both go.
        if arg == "--set" && words.args.get(i + 1).is_some_and(|n| skips_launcher(n)) {
            skip_value = true;
            continue;
        }
        // `--done=<path>` / `--done <path>` only pairs with `--prepare` or `--play` (e.g. PrimeRecomp exits 2 if passed alone).
        if arg.eq_ignore_ascii_case("--done") {
            skip_value = true;
            continue;
        }
        if arg.to_ascii_lowercase().starts_with("--done=") {
            continue;
        }
        if skips_launcher(arg) {
            continue;
        }
        args.push(arg.clone());
    }
    let env = words.env.into_iter().filter(|(k, _)| k != "RECOMPLAUNCHER").collect();
    Words { args, env }
}

/// What the port says about closing with an exit code.
#[derive(Debug, PartialEq)]
pub enum Exit {
    /// How it closes when it's quit normally: nothing went wrong.
    Ok,
    /// Its message for the player.
    Message(String),
}

/// The file's word on `code`, when `exe` is one of its programs. A key matches the code as it is or, for a Windows
/// status, as the unsigned number it's often written as ("3221225477" for -1073741819).
pub fn exit(m: &Manifest, app_dir: &Path, exe: &Path, code: i32) -> Option<Exit> {
    if !starts(m, app_dir, exe) {
        return None;
    }
    let said = m.exit_codes.iter().find(|(key, _)| {
        let key = key.trim();
        let parsed = match key.strip_prefix("0x").or_else(|| key.strip_prefix("0X")) {
            Some(hex) => i64::from_str_radix(hex, 16).ok(),
            None => key.parse::<i64>().ok(),
        };
        parsed.is_some_and(|k| k == code as i64 || k == code as u32 as i64)
    })?;
    let text = said.1.trim();
    if text.eq_ignore_ascii_case("ok") {
        return Some(Exit::Ok);
    }
    // A message, not a document: kept to what a dialog shows.
    let text: String = text.chars().take(600).collect();
    (!text.is_empty()).then_some(Exit::Message(text))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manifest(json: &str) -> Manifest {
        parse(json).expect("a format 1 file")
    }

    #[test]
    fn its_programs_are_given_for_the_system_asked() {
        let m = manifest(
            r#"{"format":1,"start":{"program":["./ActRaiserRecompBuilder.exe","bin/ActRaiserRecompBuilder.AppImage","{install}/Game.exe","Game.app"]}}"#,
        );
        assert_eq!(programs_for(&m, "windows"), ["ActRaiserRecompBuilder.exe"]);
        assert_eq!(programs_for(&m, "linux"), ["bin/ActRaiserRecompBuilder.AppImage"]);
        assert_eq!(programs_for(&m, "macos"), ["Game.app"]);
    }

    #[test]
    fn its_own_launcher_window_loses_only_what_skips_it() {
        let words = Words {
            args: [
                "--play",
                "--data",
                "/a/recompdata",
                "--no-update-check",
                "--aln-skip-launcher",
                "--set",
                "launcher.show=off",
                "--set",
                "audio=1",
                "--game",
                "/c/game.iso",
            ]
            .map(String::from)
            .to_vec(),
            env: vec![("RECOMPLAUNCHER".into(), "1".into()), ("RECOMPLAUNCHER_DATA".into(), "/a/recompdata".into()), ("SDL_HINT".into(), "1".into())],
        };
        let own = with_own_launcher(words);
        assert_eq!(own.args, ["--data", "/a/recompdata", "--no-update-check", "--set", "audio=1", "--game", "/c/game.iso"]);
        assert_eq!(own.env, vec![("RECOMPLAUNCHER_DATA".to_string(), "/a/recompdata".to_string()), ("SDL_HINT".to_string(), "1".to_string())]);

        // PrimeRecomp pairs `--play` with `--done=<path>`; opening its own launcher must drop `--done` too.
        let prime = with_own_launcher(Words { args: vec!["--play".into(), "--done=/a/recompdata/primerecomp.prepared".into()], env: vec![] });
        assert!(prime.args.is_empty());

        let split_done = with_own_launcher(Words {
            args: vec!["--play".into(), "--done".into(), "/a/recompdata/primerecomp.prepared".into(), "--data".into(), "/a/recompdata".into()],
            env: vec![],
        });
        assert_eq!(split_done.args, vec!["--data", "/a/recompdata"]);
    }

    #[test]
    fn reads_format_1_only_and_prefers_the_apps_own_file() {
        assert!(parse(r#"{"format":2}"#).is_none());
        assert!(parse("{").is_none());
        assert!(parse("\u{feff}{\"format\":1}").is_some());
        let dir = tempfile::tempdir().unwrap();
        let catalog = r#"{"format":1,"start":{"program":"catalog.exe"}}"#;
        assert_eq!(read(dir.path(), Some(catalog)).unwrap().start.program, vec!["catalog.exe"]);
        std::fs::write(dir.path().join(FILE), r#"{"format":1,"start":{"program":["own.exe"]}}"#).unwrap();
        assert_eq!(read(dir.path(), Some(catalog)).unwrap().start.program, vec!["own.exe"]);
        assert!(read(&dir.path().join("none"), None).is_none());
    }

    #[test]
    fn passes_arguments_and_environment_but_never_a_copy() {
        let dir = tempfile::tempdir().unwrap();
        let app = dir.path();
        let m = manifest(
            r#"{"format":1,"start":{"program":["bin/Game.exe","game"],
                "args":["--no-update-check","--iso","{input:game}","--dlc1={input:dlc1}","--data","{data}","{game}","--odd={nope}"],
                "env":{"GAME_HOME":"{install}/home","GAME_ISO":"{input:game}","PATH":"x"}}}"#,
        );
        let words = start_words(&m, app, &app.join("bin/Game.exe"), false, &Default::default());
        let data = app.join(DATA).to_string_lossy().into_owned();
        assert_eq!(words.args, vec!["--no-update-check".to_string(), "--data".into(), data.clone()]);
        assert_eq!(
            words.env,
            vec![
                ("GAME_HOME".to_string(), format!("{}/home", app.to_string_lossy())),
                ("RECOMPLAUNCHER".into(), "1".into()),
                ("RECOMPLAUNCHER_DATA".into(), data),
                ("RECOMPLAUNCHER_MODE".into(), "desktop".into()),
            ]
        );
        assert!(app.join(DATA).is_dir());
        // By name anywhere in the folder, and not for another program.
        assert!(!start_words(&m, app, &app.join("game"), false, &Default::default()).args.is_empty());
        let other = start_words(&m, app, &app.join("Settings.exe"), false, &Default::default());
        assert_eq!(other, Words { args: vec![], env: launcher_env(app, false) });
    }

    #[test]
    fn a_port_is_always_told_its_in_a_launcher() {
        let dir = tempfile::tempdir().unwrap();
        let app = dir.path();
        let told = |json: &str| {
            start_words(&manifest(json), app, &app.join("game.exe"), false, &Default::default()).env.iter().any(|(k, v)| k == "RECOMPLAUNCHER" && v == "1")
        };
        assert!(told(r#"{"format":1,"start":{"program":["game.exe"]}}"#));
        // Whether or not its setup step has run, so its own updater never replaces what Quiver installed.
        assert!(told(r#"{"format":1,"start":{"program":["game.exe"]},"prepare":{"program":["game.exe"],"args":["--prepare","{input:game}"]}}"#));
        assert!(told(r#"{"format":1,"start":{"program":["game.exe"]},"prepare":{"program":["game.exe"],"done":["{install}/build/game.pak"]}}"#));
        // A program the file doesn't start, and a file that names none.
        assert!(told(r#"{"format":1,"start":{"program":["other.exe"]}}"#));
        assert!(told(r#"{"format":1}"#));
    }

    #[test]
    fn exit_codes_say_ok_or_a_message_for_the_files_programs_only() {
        let m = manifest(
            r#"{"format":1,"start":{"program":["Game.exe"]},"exit_codes":{"65":"Pick your USA copy again.","1":"ok","3221225477":"Update your graphics driver.","0x2":"Two."}}"#,
        );
        let app = Path::new("/games/Game");
        let exe = app.join("Game.exe");
        assert_eq!(exit(&m, app, &exe, 65), Some(Exit::Message("Pick your USA copy again.".into())));
        assert_eq!(exit(&m, app, &exe, 1), Some(Exit::Ok));
        assert_eq!(exit(&m, app, &exe, -1073741819), Some(Exit::Message("Update your graphics driver.".into())));
        assert_eq!(exit(&m, app, &exe, 2), Some(Exit::Message("Two.".into())));
        assert_eq!(exit(&m, app, &exe, 3), None);
        assert_eq!(exit(&m, app, &app.join("Tool.exe"), 65), None);
    }

    #[test]
    fn any_appimage_stands_for_the_one_named_and_wine_gets_windows_paths() {
        let m = manifest(r#"{"format":1,"start":{"program":["Game-x86_64.AppImage"],"args":["--data={data}","--docs={documents}"]}}"#);
        let app = Path::new("/games/Game");
        let words = start_words(&m, app, &app.join("Game-1.2-x86_64.AppImage"), false, &Default::default());
        assert!(!words.args.is_empty());
        let m = manifest(r#"{"format":1,"start":{"program":["Game.exe"],"args":["--data={data}","--docs={documents}"]}}"#);
        let dir = tempfile::tempdir().unwrap();
        let words = start_words(&m, dir.path(), &dir.path().join("Game.exe"), true, &Default::default());
        let expected = format!("--data=Z:{}", dir.path().join(DATA).to_string_lossy().replace('/', "\\"));
        if cfg!(unix) {
            assert_eq!(words.args, vec![expected]);
        }
    }

    #[test]
    fn resolves_packs_editions_and_mixed_lists() {
        let pack = manifest(
            r#"{"format":1,"games":[
                {"id":"red","name":"Pokemon Red","args":["--game=red","--rom={input:romred}"],"inputs":["romred"]},
                {"id":"gold","name":"Pokemon Gold","args":["--game=gold","--rom={input:romgold}"],"inputs":["romgold"],"console":"gbc"}
            ]}"#,
        );
        let res = resolved_games(&pack);
        assert_eq!(res.kind, "pack");
        assert_eq!(res.games.len(), 2);
        assert!(res.games[0].has_args);
        assert_eq!(res.games[1].console.as_deref(), Some("gbc"));

        // Pure single-game editions.
        let editions = manifest(
            r#"{"format":1,"games":[
                {"id":"sw","name":"My Game","console":"switch","inputs":["sw"]},
                {"id":"ps4","name":"My Game Complete","console":"ps4","inputs":["ps4","music"],"edition_of":"sw"}
            ],"inputs":[{"id":"sw"},{"id":"ps4"},{"id":"music","optional":true}]}"#,
        );
        let res = resolved_games(&editions);
        assert_eq!(res.kind, "editions");
        assert_eq!(res.games.len(), 1);
        assert_eq!(res.games[0].editions.len(), 2);
        assert!(res.games[0].optional_inputs.is_empty());
        assert_eq!(res.games[0].editions[1].optional_inputs, ["music"]);

        // Invalid edition_of (duplicate console) falls back to standalone entry in pack.
        let dup = manifest(
            r#"{"format":1,"games":[
                {"id":"a","name":"Game A","console":"switch"},
                {"id":"b","name":"Game B","console":"switch","edition_of":"a"}
            ]}"#,
        );
        let res = resolved_games(&dup);
        assert_eq!(res.kind, "pack");
        assert_eq!(res.games.len(), 2);
    }

    #[test]
    fn appends_game_args_with_input_and_data_substitution() {
        let dir = tempfile::tempdir().unwrap();
        let app = dir.path();
        let m = manifest(
            r#"{"format":1,
                "start":{"program":["g1r.exe"],"args":["--play"]},
                "games":[
                    {"id":"red","name":"Pokemon Red","args":["--game=red","--rom","{input:romred}","--opt={input:opt}","--saves={data}/red"],"inputs":["romred"]},
                    {"id":"gold","name":"Pokemon Gold","args":["--game=gold","--rom={input:romgold}"],"inputs":["romgold"]}
                ]}"#,
        );
        let inputs = BTreeMap::from([("romred".into(), app.join("red.gb"))]);
        let words = start_words_for_game(&m, app, &app.join("g1r.exe"), false, &Default::default(), Some("red"), &inputs);
        let data = app.join(DATA).to_string_lossy().into_owned();
        let rom = app.join("red.gb").to_string_lossy().into_owned();
        assert_eq!(words.args, vec!["--play", "--game=red", "--rom", &rom, &format!("--saves={data}/red")]);
        // Without a game_id (e.g. own launcher window), no per-game args are added.
        let menu = start_words_for_game(&m, app, &app.join("g1r.exe"), false, &Default::default(), None, &inputs);
        assert_eq!(menu.args, vec!["--play"]);
    }
}
