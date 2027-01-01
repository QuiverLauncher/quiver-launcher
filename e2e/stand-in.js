/**
 * The launcher's Rust side, stood in for in the page (before it starts) when only its web side runs: phone.js's
 * screens and web/'s controller tests. It answers native.ts's calls with what's in `state`, the saved files (library,
 * installs, settings…), kept in memory; and carries events (listen and emit) between the page and a test, in the order
 * sent, as Tauri's event plugin does. `config` changes the computer it says it is (phone.js's says Android). Anything else (set_theme, log_error…) does nothing, as there's nothing to see of it.
 *
 * Passed to Playwright's addInitScript, so it can use nothing from outside itself but its argument.
 */
export function standInForRust({ api, state = {}, config: more = {}, maximized = false, fresh = false }) {
  // The first start's setup (setup.tsx) is taken as done, unless a test's settings say `setupDone: false`; how apps
  // update (app-updates.tsx) as answered, so its banner isn't over every test.
  // The launcher as it was before its new defaults (a smaller, combined grid, a quieter top bar…), which the tests were
  // written for; a test's own settings over them.
  const before = {
    library: { cardScale: 1, size: "medium", nameOrder: "game", marks: true, installedMarks: true, fadeUninstalled: false, searchSize: 1, padding: 0, cardFont: "inter", hoverBlur: 0, byGame: false, details: ["icon", "subtitle"], bannerShows: "playing", bannerSlides: "3", groupIcons: false, shortNames: false, groupCounts: false, groupRow: false, stickySearch: false, ...state.settings?.library },
    topBarHidden: ["fullscreen", "sound"],
    topBarLayoutTabs: false,
    topBarHome: "full",
    topBarColor: "flat",
    topBarPageNames: false,
    librarySort: "played",
    libraryBackgroundEffect: state.settings?.libraryBackground ? "picture" : "off",
  };
  const files = {
    library: [],
    installs: {},
    catalog: {},
    collections: [],
    ...state,
    settings: fresh ? { ...state.settings } : { setupDone: true, appUpdatesAsked: true, ...before, ...state.settings, library: before.library },
  };
  const config = {
    api,
    // Nothing listens at either: no account, and no usage data sent anywhere.
    convex: "http://127.0.0.1:1/convex",
    usageHost: "http://127.0.0.1:1/usage",
    githubApi: "https://api.github.com",
    gitlabApi: "https://gitlab.com/api/v4",
    returnTo: "",
    os: "linux",
    arch: "x64",
    appsDir: "/home/player/Games/Quiver",
    cacheDir: "/home/player/.local/share/quiver/cache",
    version: "4.0.0",
    home: "/home/player",
    user: null,
    ...more,
  };
  let next = 0;
  const callbacks = new Map();
  // Each event's listeners: their callbacks, by the listener's id.
  const listeners = new Map();
  // Pages the launcher asked the system's browser to open, and every call to the Rust side but its events'.
  window.__opened = [];
  window.__calls = [];
  // Downloads under way, by app: `resolve({})` finishes one, as installed.
  window.__installs = new Map();
  // The download cache (cache.rs): what tests put in it, by hash, and what was fetched into it.
  window.__cache = { files: [], fetched: [] };
  const answers = {
    open_url: ({ url }) => void window.__opened.push(url),
    cache_status: () => ({ files: window.__cache.files.length, bytes: window.__cache.files.reduce((n, f) => n + f.size, 0), entries: window.__cache.files }),
    cache_has: ({ checksums }) => checksums.map((c) => window.__cache.files.some((f) => c.endsWith(f.hash))),
    // A test can make a fetch fail or wait (`window.__cache.onFetch`), as a blocked file or a slow download would.
    cache_fetch: async ({ request }) => {
      window.__cache.fetched.push(request);
      await window.__cache.onFetch?.(request, window.__cache.fetched.length);
    },
    cache_remove: ({ hashes }) => void (window.__cache.files = hashes ? window.__cache.files.filter((f) => !hashes.includes(f.hash)) : []),
    cache_clean: () => 0,
    // A README kept for an app (window.__cache.readmes, by app id), and those kept since.
    cache_readme_save: ({ app, readme, images }) => {
      (window.__cache.saved ??= []).push({ app, readme, images });
      return true;
    },
    cache_readme_read: ({ app }) => window.__cache.readmes?.[app] ?? null,
    cache_open_app: ({ app }) => void window.__opened.push(`cache:${app}`),
    webview_cache_status: () => (config.os === "windows" ? (files.webviewCache ?? { dir: "C:\\Users\\Player\\AppData\\Local\\com.quiverlauncher.app\\EBWebView", totalBytes: 148 * 1024 * 1024, cacheBytes: 92 * 1024 * 1024, files: 1420, isolated: false }) : null),
    webview_cache_clear: () => {
      if (files.webviewCache) files.webviewCache = { ...files.webviewCache, totalBytes: Math.max(0, files.webviewCache.totalBytes - files.webviewCache.cacheBytes), cacheBytes: 0, files: 210 };
    },
    webview_cache_open: () => void window.__opened.push("webview-cache"),
    config: () => config,
    // The computer's PC specs (specs.rs), unless a test's config says otherwise (`pcSpecs`).
    pc_specs: () => more.pcSpecs ?? { cpu: "AMD Ryzen 5 5600", gpu: "AMD Radeon RX 6600", ramGb: 16 },
    // Every apps folder is there with room to spare, unless a test says otherwise (`appsFolderStates`, by path).
    apps_folder_states: ({ paths }) => paths.map((p) => files.appsFolderStates?.[p] ?? { exists: true, free: 500e9 }),
    missing_apps: ({ apps }) => {
      if (!files.missingDirs?.length) return [];
      const norm = (p) => p.replace(/[\\/]+/g, "/").replace(/\/$/, "");
      const missing = files.missingDirs.map(norm);
      return apps
        .filter((a) => {
          const dir = norm(a.dir ?? `${config.appsDir}/${a.folder}`);
          return missing.some((m) => dir === m || dir.startsWith(`${m}/`));
        })
        .map((a) => a.id);
    },
    pick_folder: ({ title, dir } = {}) => {
      if (files.browse && (files.__tvPickerMode || config.gameMode)) {
        const id = ++next;
        window.__picks ??= new Map();
        return new Promise((resolve) => {
          window.__picks.set(id, resolve);
          const ask = { id, folder: true, title, dir: dir ?? null, extensions: [] };
          answers["plugin:event|emit"]({ event: "pick", payload: ask });
        });
      }
      return Array.isArray(files.pickFolder) ? (files.pickFolder.shift() ?? null) : (files.pickFolder ?? null);
    },
    find_apps_in_folder: ({ to, apps }) => {
      const hit = files.foundAppsInFolder?.[to];
      if (!hit) return { folder: to, apps: [] };
      const wanted = new Set((apps ?? []).map((a) => a.id));
      return { folder: hit.folder, apps: wanted.size ? hit.apps.filter((a) => wanted.has(a.id)) : hit.apps };
    },
    move_app: ({ to, folder }) => ({ dir: [to, folder].join("\\"), left: null }),
    // A move of apps into an apps folder: there's room, and every one of them gets there.
    apps_folder_refusal: () => null,
    move_apps_folder: ({ to, apps }) => {
      config.appsDir = to;
      return { appsDir: to, moved: apps.length, inside: apps.map((a) => a.id), left: [], failed: [] };
    },
    bootstrap_state: () => {
      if (files.stateFailure) throw files.stateFailure;
      const problems = files.stateProblems ?? [];
      if (problems.length) {
        return { problems, config: null, library: null, installs: null, catalog: null, settings: null, collections: null, cachedArt: {} };
      }
      const cachedArt = {};
      if (files.cachedArt) {
        const store = files.cachedArt;
        const catalog = files.catalog ?? {};
        const add = (u) => {
          if (typeof u === "string" && Object.hasOwn(store, u)) cachedArt[u] = store[u];
        };
        for (const item of files.library ?? []) {
          if (item.removed) continue;
          const entry = catalog[item.id];
          if (entry) {
            add(entry.artwork);
            for (const slot of ["capsule", "header", "hero", "logo"]) add(entry.libraryArt?.[slot]);
          }
          if (item.overrides) {
            add(item.overrides.cover);
            if (item.overrides.pictures) for (const v of Object.values(item.overrides.pictures)) add(v);
          }
        }
      }
      return {
        problems: [],
        config,
        library: files.library ?? null,
        installs: files.installs ?? null,
        catalog: files.catalog ?? null,
        settings: files.settings ?? null,
        collections: files.collections ?? null,
        cachedArt,
      };
    },
    read_state: ({ name }) => files[name] ?? null,
    write_state: ({ name, value }) => void (files[name] = value),
    // Damaged files, if `state` says so (stateProblems), or the Rust side not answering (stateFailure).
    state_problems: () => {
      if (files.stateFailure) throw files.stateFailure;
      return files.stateProblems ?? [];
    },
    take_last_crash: () => null,
    list_snapshots: () => [],
    // A Quiver Launcher 3 library found by itself, and its apps folders, if `state` says so (v3Library, v3AppsFolders).
    find_v3_library: () => files.v3Library ?? null,
    v3_apps_folders: () => files.v3AppsFolders ?? [],
    find_existing_install: ({ path }) => files.existingInstalls?.[path] ?? null,
    controllers: () => [],
    list_protons: () => [],
    list_programs: ({ folder }) => files.programs?.[folder] ?? [],
    prefix_layout: () => "other",
    flatten_prefix: () => null,
    automatic_runner: () => null,
    installed_mods: () => [],
    mod_packages: () => [],
    // A newer Quiver Launcher, if `state` says so (launcherUpdate).
    check_update: () => files.launcherUpdate ?? null,
    other_audio_playing: () => Boolean(files.otherAudioPlaying),
    pick_music_many: () => files.pickMusicMany ?? [],
    music_in_folder: ({ path }) => files.musicInFolder?.[path] ?? [],
    // The library's background: what the picker answers (pickBackground), and a picture for any file but a missing one.
    pick_background: () => files.pickBackground ?? null,
    // A picture for an app: the copy's name, or a refusal when a test says so.
    pick_artwork: ({ slot }) => {
      if (files.artworkProblem) throw files.artworkProblem;
      return files.pickArtwork ? `${slot}-1.png` : null;
    },
    // A picture brought over from Quiver Launcher 3: the copy's name, for its kind.
    import_artwork: ({ slot }) => `${slot}-v3.png`,
    // Cropped/edited artwork bytes saved from the Customize Artwork canvas.
    save_artwork_bytes: ({ slot }) => {
      files.savedArtworkCount = (files.savedArtworkCount ?? 0) + 1;
      return `${slot}-crop-${files.savedArtworkCount}.png`;
    },
    // CORS-free data URL preview for remote SteamGridDB/LaunchBox/URL images.
    fetch_artwork_data_url: ({ url }) => {
      if (files.fetchArtworkProblem) throw files.fetchArtworkProblem;
      if (!/^https:\/\//.test(url)) throw "Use an https:// image address.";
      return files.artworkDataUrl ?? "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==";
    },
    // SteamGridDB BYOK search & artwork mocks for web E2E tests.
    sgdb_search: ({ key, query }) => {
      if (!key?.trim()) throw "Add a SteamGridDB API key first.";
      if (files.sgdbBadKey && key.trim() === files.sgdbBadKey) throw "SteamGridDB didn't accept that API key.";
      if (Array.isArray(files.sgdbGames)) return files.sgdbGames;
      return query?.trim() ? [{ id: "42", name: query.trim(), subtitle: "1998" }] : [];
    },
    sgdb_artwork: ({ key, gameId, slot }) => {
      if (!key?.trim()) throw "Add a SteamGridDB API key first.";
      if (files.sgdbArtwork?.[slot]) return files.sgdbArtwork[slot];
      if (Array.isArray(files.sgdbArtwork)) return files.sgdbArtwork;
      return [
        {
          id: `sgdb-${gameId}-${slot}-1`,
          url: `https://art.example/sgdb-${slot}-1.png`,
          thumb: `https://art.example/sgdb-${slot}-1-thumb.png`,
          width: slot === "box" ? 600 : 1920,
          height: slot === "box" ? 900 : 620,
          category: "alternate",
          author: "artist",
        },
      ];
    },
    // LaunchBox GamesDB public search & artwork mocks for web E2E tests.
    launchbox_search: ({ query }) => {
      if (Array.isArray(files.launchboxGames)) return files.launchboxGames;
      return query?.trim() ? [{ id: "3", name: query.trim(), subtitle: "Nintendo 64", thumb: "https://art.example/lb-thumb.png" }] : [];
    },
    launchbox_artwork: ({ gameId, slot }) => {
      if (files.launchboxArtwork?.[slot]) return files.launchboxArtwork[slot];
      if (Array.isArray(files.launchboxArtwork)) return files.launchboxArtwork;
      return [
        {
          id: `lb-${gameId}-${slot}-1`,
          url: `https://art.example/lb-${slot}-1.png`,
          thumb: `https://art.example/lb-${slot}-1-thumb.png`,
          width: 1400,
          height: 2100,
          category: slot === "logo" ? "Clear Logo" : slot === "banner" ? "Fanart - Background" : "Box - Front",
          region: "North America",
        },
      ];
    },
    // Locally cached library artwork (library_art.rs): seeded via `state.cachedArt` (`url -> filename`), and when
    // `state.cacheLibraryArt` is enabled, `library_art_sync` simulates downloading missing URLs and pruning orphans.
    library_art_cached: ({ urls }) => {
      const store = files.cachedArt;
      if (!store) return {};
      return Object.fromEntries(urls.filter((u) => Object.hasOwn(store, u)).map((u) => [u, store[u]]));
    },
    library_art_sync: ({ urls, prune }) => {
      if (!files.cacheLibraryArt && !files.cachedArt) return {};
      files.cachedArt ??= {};
      const store = files.cachedArt;
      const wanted = new Set(urls);
      if (files.cacheLibraryArt) {
        for (const u of wanted) {
          if (!Object.hasOwn(store, u) && /^https:\/\//.test(u)) store[u] = `lib-${String(Object.keys(store).length + 1).padStart(32, "0")}.png`;
        }
      }
      if (prune) {
        for (const key of Object.keys(store)) {
          if (!wanted.has(key)) delete store[key];
        }
      }
      return Object.fromEntries(urls.filter((u) => Object.hasOwn(store, u)).map((u) => [u, store[u]]));
    },
    read_background: ({ path }) => {
      if (path.includes("missing")) throw new Error("os error 2");
      const png = "iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAFklEQVR4nGP8z8DAwMDAxMDAwMAAAAwuAQ8pwYnLAAAAAElFTkSuQmCC";
      return Uint8Array.from(atob(png), (c) => c.charCodeAt(0)).buffer;
    },
    // A download that stays under way till a test finishes it (window.__installs) or Cancel stops it: what an install
    // does is the real app's to show (the tests one folder up).
    install: ({ request }) => {
      (window.__installRequests ??= []).push(request);
      return new Promise((resolve, reject) => window.__installs.set(request.id, { resolve, reject }));
    },
    cancel_install: ({ id }) => {
      window.__installs.get(id)?.reject("cancelled");
      window.__installs.delete(id);
    },
    // An app's saves (saves-tab.tsx): none known and no backups; making and restoring them is the real app's to show.
    saves_info: () => ({ places: [], from: "none", backups: [], keep: 10 }),
    shortcut_requests: () => [],
    // quiverlauncher:// links a test hands the page (window.__links), with the open-links event it emits itself.
    take_links: () => (window.__links ?? []).splice(0),
    saves_choose: () => ({ places: [], from: "none", backups: [], keep: 10 }),
    saves_to_ask: () => [],
    saves_to_report: () => ({ os: "linux", places: [] }),
    saves_restore_plan: () => [],
    // The keychain: a test's own `secrets`, such as a GitHub token; none else.
    secret_get: ({ key }) => files.secrets?.[key] ?? null,
    // GitLab's request limit, as the real Rust side reads it: the page can't see these headers itself.
    gitlab_limit: async ({ url, token }) => {
      const response = await fetch(url, { headers: token ? { "PRIVATE-TOKEN": token } : {} });
      const header = (name) => {
        const value = response.headers.get(name);
        return value == null ? null : Number(value);
      };
      return {
        status: response.status,
        limit: header("ratelimit-limit"),
        remaining: header("ratelimit-remaining"),
        reset: header("ratelimit-reset"),
        retryAfter: header("retry-after"),
      };
    },
    // A repository host's API answer, as the real Rust side fetches it for a host without CORS.
    provider_http: async ({ request }) => {
      const response = await fetch(request.url, { headers: request.headers });
      const headers = {};
      response.headers.forEach((value, name) => {
        if (/^(content-type|etag|last-modified|link|retry-after|x-ratelimit-|ratelimit-)/i.test(name)) headers[name] = value;
      });
      return { status: response.status, headers, body: await response.text() };
    },
    // The player's own copy of a game (own-copy-setup.tsx): none found, and one set up stays where it was put.
    find_copies: () => files.foundCopies ?? [],
    // In-app TV / Game Mode file browser (picker.rs): when `files.browse` is seeded in a test and TV picker mode is on,
    // pick_copy / pick_folder emit `"pick"` and resolve through `picked` just like Rust does.
    tv_picker_mode: ({ on }) => void (files.__tvPickerMode = Boolean(on)),
    browse: ({ path }) => {
      const listings = files.browse ?? {};
      const key = path ?? files.browseDefault ?? Object.keys(listings)[0] ?? config.home ?? "/home/player";
      const found = listings[key] ?? listings[key.replace(/[\\/]+$/, "")];
      if (found) return found;
      return {
        path: key,
        parent: null,
        entries: [],
        places: [{ name: "Home", path: config.home ?? "/home/player", kind: "quick" }],
      };
    },
    picked: ({ id, path }) => {
      const resolve = window.__picks?.get(id);
      if (resolve) {
        window.__picks.delete(id);
        resolve(path ?? null);
      }
    },
    // Share your setup (share-setup-ui.tsx): the file the player picks (`files.pickCopy`), and what reading it finds
    // (`files.sharedCopies`, by path), as own_copy.rs would.
    pick_copy: ({ file, dir } = {}) => {
      if (files.browse && (files.__tvPickerMode || config.gameMode)) {
        const id = ++next;
        window.__picks ??= new Map();
        return new Promise((resolve) => {
          window.__picks.set(id, resolve);
          const ask = {
            id,
            folder: file?.kind === "folder",
            title: file?.label ? `Choose ${file.label}` : "Choose your copy",
            dir: dir ?? null,
            extensions: file?.extensions ?? [],
          };
          answers["plugin:event|emit"]({ event: "pick", payload: ask });
        });
      }
      return files.pickCopy ?? null;
    },
    shared_copy: ({ path }) => {
      const found = files.sharedCopies?.[path];
      if (!found) throw "That file isn't there any more.";
      return found;
    },
    copy_present: () => true,
    copy_in_place: () => files.copyInPlace ?? null,
    // The files a port's own setup step needs and the player hasn't given (port_prepare.rs): none.
    // The files a port's own setup step still needs (port_prepare.rs): those a test gives in `files.portMissing`, by folder.
    port_prepare_missing: ({ folder }) => files.portMissing?.[folder] ?? [],
    // What a port's own setup step asks (prepare_options.rs): the options a test gives in `files.prepareOptions`, by folder, as they start; on as the player answered since.
    port_prepare_options: ({ folder, launch }) => {
      const options = files.prepareOptions?.[folder];
      if (!options) return null;
      const said = launch.prepareAnswers?.[""] ?? {};
      const now = options.map((o) => ({ note: null, license: null, required: false, ...o, on: said[o.id]?.on ?? o.on }));
      return { scope: null, perGame: false, ask: now.some((o) => !said[o.id] || (o.required && !o.on)), options: now };
    },
    // Whether a port has its own setup file (port_setup.rs): the apps a test names in `files.portSetup`.
    port_setup_present: ({ folder }) => Boolean(files.portSetup?.includes(folder)),
    // Resolved `games[]` from a port's `recomplauncher.json` (port_setup.rs): test override or parsed from `setupFile`.
    port_manifest_games: ({ folder, setupFile }) => {
      if (files.portManifestGames && folder in files.portManifestGames) return files.portManifestGames[folder];
      if (!setupFile) return null;
      try {
        const m = JSON.parse(setupFile);
        if (m?.format !== 1 || !Array.isArray(m.games) || m.games.length < 2) return null;
        const leads = new Map();
        const editionsByLead = new Map();
        const attached = new Set();
        for (const g of m.games) if (g?.id && g?.name && !g.edition_of) leads.set(g.id, g);
        for (const g of m.games) {
          if (g?.id && g?.name && g.edition_of && leads.has(g.edition_of) && g.console && leads.get(g.edition_of).console) {
            const list = editionsByLead.get(g.edition_of) ?? [];
            list.push(g);
            editionsByLead.set(g.edition_of, list);
            attached.add(g.id);
          }
        }
        const optionalInputs = (g) => (g.inputs ?? []).filter((id) => m.inputs?.some((i) => i?.id === id && i.optional === true));
        const resolved = [];
        for (const g of m.games) {
          if (!g?.id || !g?.name || attached.has(g.id)) continue;
          const eds = editionsByLead.get(g.id);
          resolved.push({
            id: g.id,
            name: g.name,
            console: g.console ?? null,
            hasArgs: Array.isArray(g.args) && g.args.length > 0,
            inputs: Array.isArray(g.inputs) ? g.inputs : [],
            optionalInputs: optionalInputs(g),
            saves: Array.isArray(g.saves) ? g.saves : [],
            editions: eds
              ? [g, ...eds].map((e) => ({
                  id: e.id,
                  name: e.name,
                  console: e.console,
                  hasArgs: Array.isArray(e.args) && e.args.length > 0,
                  inputs: Array.isArray(e.inputs) ? e.inputs : [],
                  optionalInputs: optionalInputs(e),
                  saves: Array.isArray(e.saves) ? e.saves : [],
                }))
              : [],
          });
        }
        const kind = resolved.length >= 2 ? "pack" : resolved[0]?.editions.length >= 2 ? "editions" : "single";
        return kind === "single" ? null : { kind, games: resolved };
      } catch {
        return null;
      }
    },
    port_game_missing: ({ folder, launch }) => {
      if (files.portGameMissing) {
        const key = launch?.portGameId ? `${folder}::${launch.portGameId}` : folder;
        if (key in files.portGameMissing) return files.portGameMissing[key];
      }
      if (!launch?.setupFile || !launch?.portGameId) return [];
      try {
        const m = JSON.parse(launch.setupFile);
        if (m?.format !== 1 || !Array.isArray(m.games) || !Array.isArray(m.inputs)) return [];
        const target = m.games.find((g) => g.id === launch.portGameId);
        if (!target) return [];
        const claimed = new Set(m.games.flatMap((g) => (Array.isArray(g.inputs) ? g.inputs : [])));
        const own = new Set(Array.isArray(target.inputs) ? target.inputs : []);
        const given = new Set((launch.copies ?? []).map((c) => c.portInput).filter(Boolean));
        return m.inputs
          .filter((i) => i?.id && (!i.optional || claimed.has(i.id)) && (own.has(i.id) || !claimed.has(i.id)) && !given.has(i.id))
          .map((i) => ({
            id: i.id,
            label: i.label ?? i.id,
            help: i.help ?? null,
            optional: i.optional === true,
            folder: Array.isArray(i.formats) && i.formats.every((f) => f.type === "folder"),
            orFolder: Array.isArray(i.formats) && i.formats.some((f) => f.type === "folder") && i.formats.some((f) => f.type !== "folder"),
            asGiven: i.role === "other",
            extensions: Array.isArray(i.formats) ? i.formats.flatMap((f) => f.extensions ?? []) : [],
          }));
      } catch {
        return [];
      }
    },
    "plugin:event|listen": ({ event, handler }) => {
      const id = ++next;
      if (!listeners.has(event)) listeners.set(event, new Map());
      listeners.get(event).set(id, handler);
      return id;
    },
    "plugin:event|unlisten": ({ event, eventId }) => void listeners.get(event)?.delete(eventId),
    // To every listener, as Tauri does: after the call returns, in the order sent.
    "plugin:event|emit": ({ event, payload }) => {
      const now = [...(listeners.get(event) ?? [])];
      setTimeout(() => now.forEach(([id, handler]) => callbacks.get(handler)?.({ event, id, payload })));
    },
    "plugin:window|is_maximized": () => maximized,
    "plugin:window|is_fullscreen": () => false,
    // In front, as a window the player is using is: TV mode only listens then.
    "plugin:window|is_focused": () => true,
    "plugin:window|is_visible": () => window.__visible ?? true,
  };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback: (callback) => {
      const id = ++next;
      callbacks.set(id, callback);
      return id;
    },
    unregisterCallback: (id) => void callbacks.delete(id),
    // The player's kept pictures (custom-art.tsx): a picture for any name.
    convertFileSrc: (path, protocol) => (protocol === "quiverart" ? "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAFklEQVR4nGP8z8DAwMDAxMDAwMAAAAwuAQ8pwYnLAAAAAElFTkSuQmCC" : path),
    invoke: async (cmd, args) => {
      if (!cmd.startsWith("plugin:event|")) window.__calls.push({ cmd, args });
      return (await answers[cmd]?.(args ?? {})) ?? null;
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: (event, id) => void listeners.get(event)?.delete(id) };
  // What the files hold now, for a test to read (the page's own copy: the launcher keeps them).
  window.__files = files;
}
