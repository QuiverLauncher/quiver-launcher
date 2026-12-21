/**
 * Quiver-native 2-pane Progressive Artwork & Title Studio (fixed height, zero clutter):
 * - Left Settings-style Rail (224px): Display name + all 5 artwork slots with live thumbnails & Custom status.
 * - Right Focused Pane (one clear step at a time):
 *   1. Pick a picture: LaunchBox / SteamGridDB / From computer… / Image URL with a spacious full-width grid,
 *      clear per-slot Reset button, and working Game / Type dropdowns.
 *   2. Frame & crop: Opens automatically when you click a picture (or click "Frame & crop"), giving the full
 *      right pane to the interactive cropper + zoom controls + in-place Live preview.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import {
  ArrowLeft,
  Check,
  Crop,
  Database,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  Link as LinkIcon,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { i18n } from "@quiverlauncher/i18n";
import type { Entry } from "@quiverlauncher/api";
import { native, type ArtCandidate, type ArtGameMatch } from "./native";
import { useLauncher } from "./store";
import { foldersOn } from "./detail";
import {
  ART_SLOTS,
  artFile,
  artSrc,
  artValues,
  artValuesOk,
  fromArtValues,
  isArtAddress,
  type ArtSlot,
  type ArtValues,
} from "./custom-art";
import {
  SLOT_CROP_SPEC,
  drawRect,
  initialTransform,
  renderCroppedDataUrl,
  type CropTransform,
} from "./artwork-cropper";
import { ArtworkCropStage, type LoadedCropImage } from "./artwork-crop-stage";
import { STEAMGRIDDB_API_KEY_URL } from "./steamgriddb-key";
import { Dialog } from "./library";
import { SETTINGS_SWITCH_CLASS } from "./settings-heading";

type SourceTab = "launchbox" | "sgdb" | "url";
type RightMode = "browse" | "crop";

/** Matches Quiver's rounded pill dialog/menu scrollbar from app.css without growing legacy CSS. */
const QUIVER_SCROLLBAR =
  "[&::-webkit-scrollbar]:w-3 [&::-webkit-scrollbar]:bg-transparent [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-[3px] [&::-webkit-scrollbar-thumb]:border-solid [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-line-strong [&::-webkit-scrollbar-thumb]:bg-clip-padding [&::-webkit-scrollbar-thumb:hover]:bg-muted [&::-webkit-scrollbar-thumb:active]:bg-accent [&::-webkit-scrollbar-button]:hidden";

type BrowserCache = {
  searches: Map<string, ArtGameMatch[]>;
  artwork: Map<string, ArtCandidate[]>;
  dataUrls: Map<string, string>;
};

type SlotCropState = {
  src: string;
  /** Original remote URL when src is a thumb preview or fetched data URL from a remote candidate. */
  remoteUrl?: string;
  /** True while src is still a low-res thumbnail preview awaiting the full-res dataUrl. */
  previewOnly?: boolean;
  transform: CropTransform;
  naturalWidth?: number;
  naturalHeight?: number;
  dirty: boolean;
};

/** Pixel-matched framed thumbnail for Left Rail rows and Live Preview. */
function FramedThumbnail({
  slot,
  width,
  height,
  crop,
  fallbackSrc,
}: {
  slot: ArtSlot;
  width: number;
  height: number;
  crop?: SlotCropState;
  fallbackSrc?: string;
}) {
  const spec = SLOT_CROP_SPEC[slot];
  if (crop?.src) {
    const r = drawRect(
      crop.transform,
      crop.naturalWidth ?? spec.width,
      crop.naturalHeight ?? spec.height,
      width,
      height,
    );
    return (
      <img
        src={crop.src}
        alt=""
        draggable={false}
        className="pointer-events-none absolute max-w-none select-none"
        style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
      />
    );
  }
  if (!fallbackSrc) {
    return (
      <div className="grid size-full place-items-center text-muted/50">
        <ImageIcon size={14} aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={fallbackSrc}
      alt=""
      className={`block size-full ${spec.preserveAlpha ? "object-contain p-1" : "object-cover"}`}
    />
  );
}

/** In-place Quiver Live Preview inside the right pane. */
function FullLivePreview({
  slot,
  title,
  entry,
  crop,
  fallbackSrc,
  onBack,
}: {
  slot: ArtSlot;
  title: string;
  entry?: Entry;
  crop?: SlotCropState;
  fallbackSrc?: string;
  onBack: () => void;
}) {
  return (
    <div className="relative flex min-h-[300px] w-full flex-1 flex-col items-center justify-center gap-4 overflow-hidden rounded-xl border border-line bg-bg p-6">
      <button
        type="button"
        onClick={onBack}
        className="absolute top-3 right-3 inline-flex h-7 items-center rounded-full border border-accent bg-accent px-3 text-xs font-semibold text-on-accent"
      >
        <Trans>Back to crop</Trans>
      </button>

      {slot === "box" && (
        <div className="flex flex-wrap items-center justify-center gap-8">
          <div className="flex flex-col items-center gap-2">
            <div className="relative h-[225px] w-[150px] overflow-hidden rounded-xl border border-line bg-panel shadow-lg">
              <FramedThumbnail slot="box" width={150} height={225} crop={crop} fallbackSrc={fallbackSrc} />
            </div>
            <span className="max-w-[180px] truncate text-xs font-semibold text-strong">{title}</span>
          </div>
          <div className="flex w-[240px] flex-col gap-2">
            <span className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
              <Trans>Sidebar &amp; list row</Trans>
            </span>
            <div className="flex items-center gap-2.5 rounded-lg border border-line bg-panel px-3 py-2.5">
              <div className="relative h-10 w-[27px] shrink-0 overflow-hidden rounded bg-field">
                <FramedThumbnail slot="box" width={27} height={40} crop={crop} fallbackSrc={fallbackSrc} />
              </div>
              <span className="min-w-0 truncate text-xs font-semibold text-strong">{title}</span>
            </div>
          </div>
        </div>
      )}

      {slot === "cover" && (
        <div className="flex flex-col items-center gap-2.5">
          <div className="relative h-[168px] w-[360px] max-w-full overflow-hidden rounded-xl border border-line bg-panel shadow-lg">
            <FramedThumbnail slot="cover" width={360} height={168} crop={crop} fallbackSrc={fallbackSrc} />
          </div>
          <span className="text-xs font-semibold text-strong">{title}</span>
        </div>
      )}

      {slot === "banner" && (
        <div className="relative h-[180px] w-full max-w-[540px] overflow-hidden rounded-xl border border-line bg-panel shadow-lg">
          <div className="relative h-[174px] w-[540px] overflow-hidden">
            <FramedThumbnail slot="banner" width={540} height={174} crop={crop} fallbackSrc={fallbackSrc} />
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-panel via-panel/50 to-transparent" />
          <div className="absolute right-4 bottom-3 left-4 flex items-center gap-3">
            <div className="size-10 shrink-0 overflow-hidden rounded-lg border border-line bg-field">
              {entry?.artwork && <img src={entry.artwork} alt="" className="size-full object-contain" />}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-strong">{title}</div>
              <div className="text-[11px] text-muted">
                <Trans>App page backdrop</Trans>
              </div>
            </div>
          </div>
        </div>
      )}

      {slot === "logo" && (
        <div className="relative flex h-[200px] w-full max-w-[440px] items-center justify-center overflow-hidden rounded-xl border border-line bg-gradient-to-br from-panel via-bg to-field p-4 shadow-lg">
          <div className="relative h-[158px] w-[280px] overflow-hidden">
            <FramedThumbnail slot="logo" width={280} height={158} crop={crop} fallbackSrc={fallbackSrc} />
          </div>
        </div>
      )}

      {slot === "icon" && (
        <div className="flex items-center gap-7">
          <div className="relative size-32 overflow-hidden rounded-2xl border border-line bg-panel shadow-lg">
            <FramedThumbnail slot="icon" width={128} height={128} crop={crop} fallbackSrc={fallbackSrc} />
          </div>
          <div className="flex items-center gap-2.5 rounded-lg border border-line bg-panel px-4 py-3">
            <div className="relative size-8 shrink-0 overflow-hidden rounded-md bg-field">
              <FramedThumbnail slot="icon" width={32} height={32} crop={crop} fallbackSrc={fallbackSrc} />
            </div>
            <span className="max-w-[180px] truncate text-sm font-semibold text-strong">{title}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Inline SteamGridDB API key setup inside the right pane. */
function InlineSgdbKeyBar({
  initialKey,
  onSaved,
  onCancel,
}: {
  initialKey: string;
  onSaved: (key: string) => void;
  onCancel?: () => void;
}) {
  const { saveSteamGridDbKey } = useLauncher();
  const [draft, setDraft] = useState(initialKey);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setChecking(true);
    setError(null);
    try {
      await native.sgdbSearch(trimmed, "Zelda");
    } catch (e) {
      if (/didn't accept|401|403/i.test(String(e))) {
        setChecking(false);
        setError(t`SteamGridDB didn't accept that API key. Check that you copied all of it.`);
        return;
      }
    }
    try {
      await saveSteamGridDbKey(trimmed);
      onSaved(trimmed);
    } catch {
      setError(t`Couldn't save the API key. Try again.`);
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-[500px] flex-1 flex-col justify-center gap-4 p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
          <KeyRound size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-sm font-semibold text-strong">
            <Trans>Connect your SteamGridDB API key</Trans>
          </h3>
          <p className="mt-1 mb-0 text-xs leading-relaxed text-muted">
            <Trans>
              Browsing SteamGridDB uses your own free API key (steamgriddb.com → Preferences → API). It stays locally in your keychain and is only sent to SteamGridDB.
            </Trans>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="password"
          aria-label={t`SteamGridDB API key`}
          placeholder={t`Paste your SteamGridDB API key`}
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
          className="h-9 min-w-[200px] flex-1 rounded-lg border border-line-strong bg-[var(--input-bg)] px-3 text-xs text-fg outline-none placeholder:text-muted focus:border-accent"
        />
        <button
          type="button"
          disabled={checking || !draft.trim()}
          onClick={() => void submit()}
          className="inline-flex h-9 items-center justify-center rounded-lg bg-accent px-4 text-xs font-semibold text-on-accent transition-colors hover:enabled:bg-accent-hover disabled:opacity-50"
        >
          {checking ? t`Checking…` : t`Save key`}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void native.openUrl(STEAMGRIDDB_API_KEY_URL)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-field px-3 text-xs font-medium text-fg transition-colors hover:bg-field-hover hover:text-strong"
        >
          <ExternalLink size={12} aria-hidden="true" />
          <Trans>Get free key</Trans>
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs text-muted hover:text-strong"
          >
            <Trans>Cancel</Trans>
          </button>
        )}
      </div>

      {error && (
        <p className="m-0 text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Spacious full-pane artwork browser for LaunchBox and SteamGridDB with session caching. */
function ArtworkBrowserPane({
  provider,
  slot,
  defaultQuery,
  preferredPlatform,
  apiKey,
  selectedUrl,
  cache,
  hidden,
  onPick,
  onOpenCrop,
  onChangeKey,
}: {
  provider: "sgdb" | "launchbox";
  slot: ArtSlot;
  defaultQuery: string;
  preferredPlatform?: string;
  apiKey?: string;
  selectedUrl?: string;
  cache: BrowserCache;
  hidden?: boolean;
  onPick: (candidate: ArtCandidate) => void;
  onOpenCrop: (candidate: ArtCandidate) => void;
  onChangeKey?: () => void;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [games, setGames] = useState<ArtGameMatch[]>([]);
  const [selectedGame, setSelectedGame] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ArtCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [loadingArt, setLoadingArt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterCat, setFilterCat] = useState("all");
  const searchSeq = useRef(0);
  const artSeq = useRef(0);

  const pickBestGame = (list: ArtGameMatch[]) => {
    const pref = preferredPlatform?.toLowerCase();
    return (pref && list.find((g) => g.subtitle?.toLowerCase().includes(pref))) || list[0]!;
  };

  const runSearch = async (term: string, force = false) => {
    const q = term.trim();
    if (!q) {
      setGames([]);
      setSelectedGame(null);
      setCandidates([]);
      return;
    }
    const cacheKey = `${provider}|${apiKey ?? ""}|${q.toLowerCase()}`;
    const cachedGames = !force ? cache.searches.get(cacheKey) : undefined;
    if (cachedGames) {
      setError(null);
      setSearching(false);
      setGames(cachedGames);
      if (cachedGames.length > 0) {
        setSelectedGame((prev) => (prev && cachedGames.some((g) => g.id === prev) ? prev : pickBestGame(cachedGames).id));
      } else {
        setSelectedGame(null);
        setCandidates([]);
      }
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    setError(null);
    try {
      const list =
        provider === "sgdb" ? await native.sgdbSearch(apiKey ?? "", q) : await native.launchboxSearch(q);
      if (seq !== searchSeq.current) return;
      cache.searches.set(cacheKey, list);
      setGames(list);
      if (list.length > 0) {
        setSelectedGame(pickBestGame(list).id);
      } else {
        setSelectedGame(null);
        setCandidates([]);
      }
    } catch (e) {
      if (seq !== searchSeq.current) return;
      setError(String(e));
      setGames([]);
      setSelectedGame(null);
      setCandidates([]);
    } finally {
      if (seq === searchSeq.current) setSearching(false);
    }
  };

  useEffect(() => {
    void runSearch(defaultQuery);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, defaultQuery, apiKey]);

  useEffect(() => {
    if (!selectedGame) {
      setCandidates([]);
      return;
    }
    const artKey = `${provider}|${apiKey ?? ""}|${selectedGame}|${slot}`;
    const cachedArt = cache.artwork.get(artKey);
    if (cachedArt) {
      setError(null);
      setLoadingArt(false);
      setFilterCat("all");
      setCandidates(cachedArt);
      return;
    }
    const seq = ++artSeq.current;
    setLoadingArt(true);
    setError(null);
    setFilterCat("all");
    const req =
      provider === "sgdb"
        ? native.sgdbArtwork(apiKey ?? "", selectedGame, slot)
        : native.launchboxArtwork(selectedGame, slot);
    req
      .then((list) => {
        if (seq !== artSeq.current) return;
        cache.artwork.set(artKey, list);
        setCandidates(list);
      })
      .catch((e) => {
        if (seq !== artSeq.current) return;
        setError(String(e));
        setCandidates([]);
      })
      .finally(() => {
        if (seq === artSeq.current) setLoadingArt(false);
      });
  }, [provider, apiKey, selectedGame, slot, cache]);

  const categories = useMemo(() => {
    if (provider !== "launchbox") return [];
    const seen = new Set<string>();
    for (const c of candidates) {
      if (c.category) seen.add(c.category);
    }
    return [...seen];
  }, [provider, candidates]);

  const visible = useMemo(
    () => (filterCat === "all" ? candidates : candidates.filter((c) => c.category === filterCat)),
    [candidates, filterCat],
  );

  const tileAspect =
    slot === "box" ? "aspect-[2/3]" : slot === "icon" ? "aspect-square" : "aspect-[16/9]";
  const gridCols =
    slot === "box" || slot === "icon" ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3";

  return (
    <div className={hidden ? "hidden" : "flex min-h-0 flex-1 flex-col gap-3"}>
      {/* Search + clear labeled Game/Type dropdowns */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-line-strong bg-[var(--input-bg)] px-2.5 focus-within:border-accent">
            <Search size={14} className="shrink-0 text-muted" aria-hidden="true" />
            <input
              type="search"
              aria-label={provider === "sgdb" ? t`Search SteamGridDB` : t`Search LaunchBox`}
              placeholder={provider === "sgdb" ? t`Search SteamGridDB…` : t`Search LaunchBox…`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void runSearch(query, true);
                }
              }}
              className="h-9 min-w-0 flex-1 bg-transparent text-xs text-fg outline-none placeholder:text-muted"
            />
          </div>
          <button
            type="button"
            disabled={searching || !query.trim()}
            onClick={() => void runSearch(query, true)}
            className="inline-flex h-9 shrink-0 items-center rounded-lg bg-field px-3.5 text-xs font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong disabled:opacity-45"
          >
            <Trans>Search</Trans>
          </button>
          {provider === "sgdb" && onChangeKey && (
            <button
              type="button"
              onClick={onChangeKey}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-muted transition-colors hover:bg-field hover:text-strong"
              title={t`Change SteamGridDB API key`}
            >
              <KeyRound size={12} aria-hidden="true" />
              <Trans>API key</Trans>
            </button>
          )}
        </div>

        {(games.length > 1 || categories.length > 1) && (
          <div className="flex flex-wrap items-center gap-2">
            {games.length > 1 && (
              <label className="flex min-w-[200px] flex-1 items-center gap-1.5 text-xs text-muted">
                <span className="shrink-0 font-medium">
                  <Trans>Game</Trans>
                </span>
                <select
                  aria-label={t`Matching game`}
                  value={selectedGame ?? ""}
                  onChange={(e) => setSelectedGame(e.target.value)}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-fg outline-none focus:border-accent"
                >
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.subtitle ? `${g.name} (${g.subtitle})` : g.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {categories.length > 1 && (
              <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted">
                <span className="shrink-0 font-medium">
                  <Trans>Filter</Trans>
                </span>
                <select
                  aria-label={t`Artwork type`}
                  value={filterCat}
                  onChange={(e) => setFilterCat(e.target.value)}
                  className="h-8 max-w-[210px] rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-fg outline-none focus:border-accent"
                >
                  <option value="all">{t`All types (${candidates.length})`}</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      </div>

      {error && (
        <p className="m-0 rounded-lg border border-danger/35 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
          {error}
        </p>
      )}

      {/* Spacious full-width artwork grid with Quiver's rounded pill scrollbar */}
      <div className={`min-h-0 flex-1 overflow-y-auto pr-1 ${QUIVER_SCROLLBAR}`}>
        {searching || loadingArt ? (
          <div className="grid h-full min-h-[240px] place-items-center text-xs text-muted">
            {searching ? <Trans>Searching…</Trans> : <Trans>Loading artwork…</Trans>}
          </div>
        ) : visible.length === 0 ? (
          <div className="grid h-full min-h-[240px] place-items-center px-4 text-center text-xs text-muted">
            {games.length === 0 ? (
              <Trans>No matching games found. Try a shorter or alternate title.</Trans>
            ) : (
              <Trans>No artwork found for this slot on the selected game.</Trans>
            )}
          </div>
        ) : (
          <div className={`grid gap-3 ${gridCols}`}>
            {visible.map((item) => {
              const picked = selectedUrl === item.url;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => onPick(item)}
                  onDoubleClick={() => onOpenCrop(item)}
                  className={`group relative flex flex-col overflow-hidden rounded-lg border bg-panel text-left transition-colors ${
                    picked ? "border-accent ring-1 ring-accent" : "border-line hover:border-accent"
                  }`}
                >
                  <div className={`relative w-full overflow-hidden bg-bg ${tileAspect}`}>
                    <img
                      src={item.thumb}
                      alt={item.category ?? ""}
                      loading="lazy"
                      className={`block size-full ${slot === "logo" || slot === "icon" ? "object-contain p-2" : "object-cover"}`}
                    />
                    {picked && (
                      <span
                        className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-accent text-on-accent shadow-sm"
                        aria-hidden="true"
                      >
                        <Check size={12} strokeWidth={2.75} />
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[10px] text-muted">
                    <span className="truncate">{item.category ?? item.author ?? ""}</span>
                    {item.width && item.height && (
                      <span className="shrink-0 tabular-nums">
                        {item.width}×{item.height}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <p className="m-0 shrink-0 text-[11px] text-muted">
        <Trans>Click any picture to select it. Double-click or use Frame &amp; crop to adjust framing.</Trans>
      </p>
    </div>
  );
}

/**
 * Quiver-native 2-pane Progressive Artwork & Title Studio modal, opened from `Change name or artwork`.
 */
export function CustomizeDialog({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { config, library, catalog, cachedArt, consoleNames, steamGridDbKey, customize } = useLauncher();
  const item = library.find((i) => i.id === id);
  const entry = catalog[id];
  const current = item?.overrides ?? {};
  const canPick = foldersOn(config.os);

  const [slot, setSlot] = useState<ArtSlot>("box");
  const [rightMode, setRightMode] = useState<RightMode>("browse");
  const [sourceTab, setSourceTab] = useState<SourceTab>("launchbox");
  const [editingKey, setEditingKey] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const [name, setName] = useState(current.name ?? "");
  const [art, setArt] = useState<ArtValues>(() => artValues(current));
  const [crops, setCrops] = useState<Partial<Record<ArtSlot, SlotCropState>>>({});
  const [pickedRemoteUrl, setPickedRemoteUrl] = useState<Partial<Record<ArtSlot, string>>>({});
  const [loadedImg, setLoadedImg] = useState<LoadedCropImage | null>(null);
  const [loadingCropSrc, setLoadingCropSrc] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [applyToGame, setApplyToGame] = useState(false);
  const [sessionSgdbKey, setSessionSgdbKey] = useState<string | undefined>(undefined);
  const [sgdbVisited, setSgdbVisited] = useState(false);
  const activeSgdbKey = sessionSgdbKey ?? steamGridDbKey;
  const browserCacheRef = useRef<BrowserCache | null>(null);
  if (!browserCacheRef.current) {
    browserCacheRef.current = { searches: new Map(), artwork: new Map(), dataUrls: new Map() };
  }
  const browserCache = browserCacheRef.current;
  const fetchSeqRef = useRef<Partial<Record<ArtSlot, number>>>({});
  const pendingFetchesRef = useRef<Partial<Record<ArtSlot, { url: string; promise: Promise<string> }>>>({});

  const primaryGame = entry?.games?.[0];
  const siblingIds = useMemo(() => {
    if (!primaryGame) return [];
    return library
      .filter((i) => i.id !== id && catalog[i.id]?.games?.some((g) => g.id === primaryGame.id))
      .map((i) => i.id);
  }, [primaryGame, id, library, catalog]);

  const activeField = ART_SLOTS.find((s) => s.slot === slot)!;
  const activeSpec = SLOT_CROP_SPEC[slot];
  const activeCrop = crops[slot];
  const currentSlotValue = art[slot].trim();
  const activeHasCustom = Boolean(currentSlotValue || activeCrop?.dirty);
  const activeFileSrc = currentSlotValue.startsWith("file:") ? artSrc(currentSlotValue, cachedArt) : undefined;
  const stageSrc = activeCrop?.src ?? activeFileSrc;
  const stageTransform: CropTransform =
    activeCrop?.transform ??
    initialTransform(
      loadedImg?.width ?? activeSpec.width,
      loadedImg?.height ?? activeSpec.height,
      slot,
    );

  const fallbackFor = (s: ArtSlot) => {
    const f = ART_SLOTS.find((x) => x.slot === s)!;
    const val = art[s].trim();
    if (val && (val.startsWith("file:") || isArtAddress(val))) return artSrc(val, cachedArt);
    return entry ? f.catalog(entry) : undefined;
  };

  const preferredPlatform = useMemo(() => {
    const first = entry?.consoles?.[0];
    return first ? (consoleNames[first] ?? first) : undefined;
  }, [entry?.consoles, consoleNames]);

  const defaultQuery = primaryGame?.title || entry?.projectName || name || "";
  const badUrl = !artValuesOk(art);
  const displayTitle = name.trim() || entry?.projectName || "";

  const selectSlot = (next: ArtSlot) => {
    setSlot(next);
    setRightMode("browse");
    setPreviewing(false);
    setSlotError(null);
  };

  const fetchDataUrlCached = (url: string): Promise<string> => {
    const cached = browserCache.dataUrls.get(url);
    if (cached) return Promise.resolve(cached);
    return native.fetchArtworkDataUrl(url).then((dataUrl) => {
      browserCache.dataUrls.set(url, dataUrl);
      return dataUrl;
    });
  };

  /**
   * Selects a remote candidate for `targetSlot`. By default stays in the browse grid for rapid
   * comparison; pass `openCrop = true` (double-click or URL "Frame & crop") to jump straight into
   * the framing canvas. Full-res bytes are fetched & cached in the background.
   */
  async function selectRemoteArtwork(
    targetSlot: ArtSlot,
    url: string,
    options?: { thumb?: string; openCrop?: boolean },
  ) {
    const { thumb, openCrop = false } = options ?? {};
    setSlotError(null);
    setPreviewing(false);
    setPickedRemoteUrl((prev) => ({ ...prev, [targetSlot]: url }));
    if (openCrop) setRightMode("crop");

    const cached = browserCache.dataUrls.get(url);
    if (cached) {
      setLoadingCropSrc(false);
      setCrops((prev) => {
        const existing = prev[targetSlot];
        if (existing && existing.src === cached && !existing.previewOnly) return prev;
        return {
          ...prev,
          [targetSlot]: {
            src: cached,
            remoteUrl: url,
            previewOnly: false,
            transform: initialTransform(SLOT_CROP_SPEC[targetSlot].width, SLOT_CROP_SPEC[targetSlot].height, targetSlot),
            dirty: true,
          },
        };
      });
      return;
    }

    const seq = (fetchSeqRef.current[targetSlot] ?? 0) + 1;
    fetchSeqRef.current[targetSlot] = seq;

    // Immediately show the thumbnail in the Left Rail so rapid clicking feels instantaneous.
    if (thumb) {
      setCrops((prev) => ({
        ...prev,
        [targetSlot]: {
          src: thumb,
          remoteUrl: url,
          previewOnly: true,
          transform: initialTransform(SLOT_CROP_SPEC[targetSlot].width, SLOT_CROP_SPEC[targetSlot].height, targetSlot),
          dirty: true,
        },
      }));
    }

    if (openCrop) setLoadingCropSrc(true);
    const promise = fetchDataUrlCached(url);
    pendingFetchesRef.current[targetSlot] = { url, promise };
    try {
      const dataUrl = await promise;
      if (fetchSeqRef.current[targetSlot] !== seq) return;
      setCrops((prev) => {
        const existing = prev[targetSlot];
        if (existing && existing.remoteUrl && existing.remoteUrl !== url) return prev;
        return {
          ...prev,
          [targetSlot]: {
            src: dataUrl,
            remoteUrl: url,
            previewOnly: false,
            transform: initialTransform(SLOT_CROP_SPEC[targetSlot].width, SLOT_CROP_SPEC[targetSlot].height, targetSlot),
            dirty: true,
          },
        };
      });
    } catch (e) {
      if (fetchSeqRef.current[targetSlot] !== seq) return;
      setSlotError(String(e));
      if (openCrop) setRightMode("browse");
    } finally {
      if (pendingFetchesRef.current[targetSlot]?.promise === promise) {
        delete pendingFetchesRef.current[targetSlot];
      }
      if (fetchSeqRef.current[targetSlot] === seq && openCrop) setLoadingCropSrc(false);
    }
  }

  async function pickLocalFile(targetSlot: ArtSlot) {
    setSlotError(null);
    setPreviewing(false);
    try {
      const file = await native.pickArtwork(t`Choose a picture`, targetSlot);
      if (!file) return;
      const stored = artFile(file);
      setArt((prev) => ({ ...prev, [targetSlot]: stored }));
      const url = artSrc(stored, cachedArt);
      setCrops((prev) => ({
        ...prev,
        [targetSlot]: {
          src: url,
          transform: initialTransform(SLOT_CROP_SPEC[targetSlot].width, SLOT_CROP_SPEC[targetSlot].height, targetSlot),
          dirty: false,
        },
      }));
      setRightMode("crop");
    } catch (e) {
      setSlotError(String(e));
    }
  }

  const handleImageReady = (img: LoadedCropImage | null) => {
    setLoadedImg(img);
    if (!img) return;
    setCrops((prev) => {
      const existing = prev[slot];
      if (!existing || existing.src !== img.src) return prev;
      const needsInit =
        existing.naturalWidth === undefined &&
        existing.transform.offsetX === 0 &&
        existing.transform.offsetY === 0;
      const nextTransform = needsInit ? initialTransform(img.width, img.height, slot) : existing.transform;
      if (
        existing.naturalWidth === img.width &&
        existing.naturalHeight === img.height &&
        nextTransform === existing.transform
      ) {
        return prev;
      }
      return {
        ...prev,
        [slot]: { ...existing, naturalWidth: img.width, naturalHeight: img.height, transform: nextTransform },
      };
    });
  };

  const resetSlot = (targetSlot: ArtSlot) => {
    fetchSeqRef.current[targetSlot] = (fetchSeqRef.current[targetSlot] ?? 0) + 1;
    delete pendingFetchesRef.current[targetSlot];
    setArt((prev) => ({ ...prev, [targetSlot]: "" }));
    setCrops((prev) => {
      const next = { ...prev };
      delete next[targetSlot];
      return next;
    });
    setPickedRemoteUrl((prev) => {
      const next = { ...prev };
      delete next[targetSlot];
      return next;
    });
    if (targetSlot === slot) {
      setRightMode("browse");
      setPreviewing(false);
    }
  };

  async function handleSave() {
    if (badUrl || saving) return;
    setSaving(true);
    setSlotError(null);
    try {
      const nextArt: ArtValues = { ...art };
      const dirtySlots = (Object.entries(crops) as [ArtSlot, SlotCropState | undefined][]).filter(
        (pair): pair is [ArtSlot, SlotCropState] => Boolean(pair[1]?.dirty),
      );

      for (const [s, crop] of dirtySlots) {
        let resolvedSrc = crop.src;
        if (crop.previewOnly && crop.remoteUrl) {
          const pending = pendingFetchesRef.current[s];
          resolvedSrc =
            pending && pending.url === crop.remoteUrl
              ? await pending.promise
              : await fetchDataUrlCached(crop.remoteUrl);
        }
        const img =
          loadedImg && loadedImg.src === resolvedSrc
            ? loadedImg.element
            : await new Promise<HTMLImageElement>((resolve, reject) => {
                const el = new Image();
                el.crossOrigin = "anonymous";
                el.onload = () => resolve(el);
                el.onerror = () => reject(new Error(t`Couldn't read the framed picture.`));
                el.src = resolvedSrc;
              });
        const transform =
          crop.naturalWidth === undefined
            ? initialTransform(img.naturalWidth || img.width, img.naturalHeight || img.height, s)
            : crop.transform;
        const dataUrl = renderCroppedDataUrl(img, transform, s);
        const file = await native.saveArtworkBytes(s, dataUrl);
        nextArt[s] = artFile(file);
      }

      const artPatch = fromArtValues(nextArt);
      customize(id, { name: name.trim() || undefined, ...artPatch });
      if (applyToGame && siblingIds.length > 0) {
        for (const siblingId of siblingIds) {
          const sibCurrent = library.find((i) => i.id === siblingId)?.overrides ?? {};
          customize(siblingId, { name: sibCurrent.name, ...artPatch });
        }
      }
      onClose();
    } catch (e) {
      setSlotError(String(e));
    } finally {
      setSaving(false);
    }
  }

  const railPreviewDims = (s: ArtSlot): { w: number; h: number } => {
    switch (s) {
      case "box":
        return { w: 28, h: 42 };
      case "cover":
        return { w: 46, h: 22 };
      case "banner":
        return { w: 48, h: 17 };
      case "logo":
        return { w: 44, h: 24 };
      case "icon":
        return { w: 30, h: 30 };
    }
  };

  const activeLabel = i18n._(activeField.label);

  return (
    <Dialog
      label={t`Customize ${entry?.projectName ?? displayTitle}`}
      size="wide"
      className="customize-dialog w-[min(980px,95vw)] overflow-hidden"
      onClose={onClose}
      over
    >
      {/* Fixed height prevents any layout jumping while loading or switching views */}
      <div className="flex h-[min(86vh,720px)] flex-col">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0">
            <h2 className="m-0 truncate text-base font-semibold text-strong">
              <Trans>Artwork &amp; title</Trans>
            </h2>
            <p className="m-0 truncate text-xs text-muted">{entry?.projectName ?? displayTitle}</p>
          </div>
          <button
            type="button"
            aria-label={t`Close`}
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-field hover:text-strong"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Calm 2-pane studio: Left Slot Rail | Right Single-Task Workspace */}
        <div className={`grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[228px_minmax(0,1fr)] md:overflow-hidden ${QUIVER_SCROLLBAR}`}>
          {/* LEFT RAIL: Display name + 5 artwork slots */}
          <aside className={`flex flex-col gap-3 border-b border-line bg-bg/55 p-3.5 md:min-h-0 md:overflow-y-auto md:border-r md:border-b-0 ${QUIVER_SCROLLBAR}`}>
            <label className="grid gap-1">
              <span className="text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                <Trans>Display name</Trans>
              </span>
              <input
                className="h-9 w-full rounded-lg border border-line-strong bg-[var(--input-bg)] px-2.5 text-xs text-fg outline-none focus:border-accent"
                aria-label={t`Name`}
                maxLength={200}
                placeholder={entry?.projectName}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <div className="flex flex-col gap-1" role="tablist" aria-label={t`Artwork slots`}>
              <span className="px-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                <Trans>1. Choose a slot</Trans>
              </span>
              {ART_SLOTS.map((f) => {
                const selected = slot === f.slot;
                const hasCustom = Boolean(art[f.slot].trim() || crops[f.slot]?.dirty);
                const dims = railPreviewDims(f.slot);
                const spec = SLOT_CROP_SPEC[f.slot];
                return (
                  <button
                    key={f.slot}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => selectSlot(f.slot)}
                    className={`relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors after:absolute after:top-1/2 after:left-1 after:h-5 after:w-[3px] after:-translate-y-1/2 after:rounded-full after:bg-accent after:transition-opacity after:content-[''] ${
                      selected
                        ? "bg-field text-strong after:opacity-100"
                        : "text-text-2 hover:bg-field/60 hover:text-strong after:opacity-0"
                    }`}
                  >
                    <div className="grid w-[48px] shrink-0 place-items-center">
                      <div
                        className="relative overflow-hidden rounded border border-line bg-panel"
                        style={{ width: dims.w, height: dims.h }}
                      >
                        <FramedThumbnail
                          slot={f.slot}
                          width={dims.w}
                          height={dims.h}
                          crop={crops[f.slot]}
                          fallbackSrc={fallbackFor(f.slot)}
                        />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <span className="truncate">{i18n._(f.label)}</span>
                        {hasCustom && (
                          <span className="rounded bg-accent-soft px-1.5 py-px text-[9px] font-semibold text-accent uppercase">
                            <Trans>Custom</Trans>
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] tabular-nums text-muted">
                        {spec.width}×{spec.height}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-auto pt-2">
              <button
                type="button"
                onClick={() => {
                  for (const s of ART_SLOTS) {
                    fetchSeqRef.current[s.slot] = (fetchSeqRef.current[s.slot] ?? 0) + 1;
                    delete pendingFetchesRef.current[s.slot];
                  }
                  setName("");
                  setArt(artValues({}));
                  setCrops({});
                  setPickedRemoteUrl({});
                  setRightMode("browse");
                }}
                className="inline-flex items-center gap-1.5 px-1 text-[11px] font-medium text-muted hover:text-accent"
              >
                <RotateCcw size={11} aria-hidden="true" />
                <Trans>Reset all to catalog</Trans>
              </button>
            </div>
          </aside>

          {/* RIGHT PANE: Either "Pick a picture" OR "Frame & crop" — one clear step at a time */}
          <section className="flex min-h-0 min-w-0 flex-col gap-3.5 p-4" data-slot={slot}>
            {/* Active slot header with clear per-slot Reset and mode switch */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="m-0 text-sm font-semibold text-strong">{activeLabel}</h3>
                  <span className="rounded-full border border-line bg-field px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted">
                    {activeSpec.width}×{activeSpec.height}
                  </span>
                </div>
                <p className="mt-0.5 mb-0 text-xs text-muted">{i18n._(activeField.hint)}</p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {rightMode === "crop" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRightMode("browse");
                      setPreviewing(false);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-field px-3 text-xs font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
                  >
                    <ArrowLeft size={13} aria-hidden="true" />
                    <Trans>Pick another picture</Trans>
                  </button>
                ) : (
                  stageSrc && (
                    <button
                      type="button"
                      onClick={() => setRightMode("crop")}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-field px-3 text-xs font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong"
                    >
                      <Crop size={13} className="text-accent" aria-hidden="true" />
                      <Trans>Frame &amp; crop</Trans>
                    </button>
                  )
                )}
                {activeHasCustom && (
                  <button
                    type="button"
                    onClick={() => resetSlot(slot)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-muted transition-colors hover:border-line-strong hover:bg-field hover:text-strong"
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    <Trans>Reset {activeLabel}</Trans>
                  </button>
                )}
              </div>
            </div>

            {slotError && (
              <p className="m-0 shrink-0 rounded-lg border border-danger/35 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                {slotError}
              </p>
            )}
            {badUrl && (
              <p className="job-error m-0 shrink-0 rounded-lg border border-danger/35 bg-danger/10 px-3 py-2 text-xs text-danger" role="alert">
                <Trans>Use an https:// image address.</Trans>
              </p>
            )}

            {rightMode === "crop" &&
              (previewing ? (
                <FullLivePreview
                  slot={slot}
                  title={displayTitle}
                  entry={entry}
                  crop={activeCrop}
                  fallbackSrc={fallbackFor(slot)}
                  onBack={() => setPreviewing(false)}
                />
              ) : (
                <ArtworkCropStage
                  slot={slot}
                  src={activeCrop?.previewOnly ? undefined : stageSrc}
                  fallbackSrc={fallbackFor(slot)}
                  loading={loadingCropSrc || Boolean(activeCrop?.previewOnly)}
                  transform={stageTransform}
                  previewing={previewing}
                  onTogglePreview={() => setPreviewing((v) => !v)}
                  onTransformChange={(next) => {
                    if (!stageSrc || activeCrop?.previewOnly) return;
                    setCrops((prev) => ({
                      ...prev,
                      [slot]: {
                        ...prev[slot],
                        src: stageSrc,
                        naturalWidth: loadedImg?.width ?? prev[slot]?.naturalWidth,
                        naturalHeight: loadedImg?.height ?? prev[slot]?.naturalHeight,
                        transform: next,
                        dirty: true,
                      },
                    }));
                  }}
                  onImageReady={handleImageReady}
                  emptyHint={t`Pick a picture first to frame and crop it here.`}
                />
              ))}

            {/* Browse pane stays mounted while cropping so going back is instant with zero reloads */}
            <div className={rightMode === "crop" ? "hidden" : "flex min-h-0 flex-1 flex-col gap-3"}>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-line bg-bg/60 p-1" role="tablist" aria-label={t`Artwork sources`}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceTab === "launchbox"}
                    onClick={() => {
                      setSourceTab("launchbox");
                      setEditingKey(false);
                    }}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                      sourceTab === "launchbox"
                        ? "bg-accent text-on-accent"
                        : "text-text-2 hover:bg-field hover:text-strong"
                    }`}
                  >
                    <Database size={12} aria-hidden="true" />
                    <Trans>LaunchBox</Trans>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceTab === "sgdb"}
                    onClick={() => {
                      setSourceTab("sgdb");
                      setSgdbVisited(true);
                      setEditingKey(false);
                    }}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                      sourceTab === "sgdb"
                        ? "bg-accent text-on-accent"
                        : "text-text-2 hover:bg-field hover:text-strong"
                    }`}
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    <Trans>SteamGridDB</Trans>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={sourceTab === "url"}
                    onClick={() => setSourceTab("url")}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                      sourceTab === "url"
                        ? "bg-accent text-on-accent"
                        : "text-text-2 hover:bg-field hover:text-strong"
                    }`}
                  >
                    <LinkIcon size={12} aria-hidden="true" />
                    <Trans>Image URL</Trans>
                  </button>
                </div>

                {canPick && (
                  <button
                    type="button"
                    aria-label={t`Choose a file for ${activeLabel}`}
                    onClick={() => void pickLocalFile(slot)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-field px-3 text-xs font-semibold text-fg transition-colors hover:border-line-strong hover:bg-field-hover hover:text-strong"
                  >
                    <FolderOpen size={13} aria-hidden="true" />
                    <Trans>From computer…</Trans>
                  </button>
                )}
              </div>

              <ArtworkBrowserPane
                provider="launchbox"
                slot={slot}
                defaultQuery={defaultQuery}
                preferredPlatform={preferredPlatform}
                selectedUrl={pickedRemoteUrl[slot]}
                cache={browserCache}
                hidden={sourceTab !== "launchbox"}
                onPick={(c) => void selectRemoteArtwork(slot, c.url, { thumb: c.thumb })}
                onOpenCrop={(c) => void selectRemoteArtwork(slot, c.url, { thumb: c.thumb, openCrop: true })}
              />

              {sourceTab === "sgdb" && (!activeSgdbKey || editingKey) && (
                <InlineSgdbKeyBar
                  initialKey={activeSgdbKey ?? ""}
                  onSaved={(savedKey) => {
                    setSessionSgdbKey(savedKey);
                    setSgdbVisited(true);
                    setEditingKey(false);
                  }}
                  onCancel={activeSgdbKey ? () => setEditingKey(false) : undefined}
                />
              )}

              {sgdbVisited && activeSgdbKey && !editingKey && (
                <ArtworkBrowserPane
                  provider="sgdb"
                  slot={slot}
                  defaultQuery={defaultQuery}
                  preferredPlatform={preferredPlatform}
                  apiKey={activeSgdbKey}
                  selectedUrl={pickedRemoteUrl[slot]}
                  cache={browserCache}
                  hidden={sourceTab !== "sgdb"}
                  onPick={(c) => void selectRemoteArtwork(slot, c.url, { thumb: c.thumb })}
                  onOpenCrop={(c) => void selectRemoteArtwork(slot, c.url, { thumb: c.thumb, openCrop: true })}
                  onChangeKey={() => setEditingKey(true)}
                />
              )}

              {sourceTab === "url" && (
                <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col justify-center gap-3 p-4">
                  <label className="grid gap-1.5">
                    <span className="text-xs font-semibold text-strong">{i18n._(activeField.address)}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="url"
                        aria-label={i18n._(activeField.address)}
                        placeholder="https://…"
                        value={currentSlotValue.startsWith("file:") ? "" : art[slot]}
                        onChange={(e) => {
                          const val = e.target.value;
                          setArt((prev) => ({ ...prev, [slot]: val }));
                          setCrops((prev) => {
                            const next = { ...prev };
                            delete next[slot];
                            return next;
                          });
                        }}
                        className="h-9 min-w-[200px] flex-1 rounded-lg border border-line-strong bg-[var(--input-bg)] px-3 text-xs text-fg outline-none focus:border-accent"
                      />
                      {isArtAddress(currentSlotValue) && (
                        <button
                          type="button"
                          onClick={() => void selectRemoteArtwork(slot, currentSlotValue, { openCrop: true })}
                          className="inline-flex h-9 items-center rounded-lg border border-line bg-field px-3 text-xs font-semibold text-fg hover:bg-field-hover hover:text-strong"
                        >
                          <Trans>Frame &amp; crop</Trans>
                        </button>
                      )}
                    </div>
                  </label>
                  <p className="m-0 text-xs leading-relaxed text-muted">
                    <Trans>
                      A cover&apos;s https:// address syncs with your Quiver account. Cropped artwork and local files stay on this computer.
                    </Trans>
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line bg-panel/70 px-5 py-3">
          <div className="min-w-0">
            {siblingIds.length > 0 && primaryGame && (
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-text-2">
                <input
                  type="checkbox"
                  className={SETTINGS_SWITCH_CLASS}
                  checked={applyToGame}
                  onChange={(e) => setApplyToGame(e.target.checked)}
                />
                <span>
                  <Trans>
                    Apply to all {siblingIds.length + 1} ports of {primaryGame.title}
                  </Trans>
                </span>
              </label>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="inline-flex h-9 min-w-[96px] items-center justify-center rounded-lg border border-line bg-field px-3.5 text-xs font-semibold text-fg transition-colors hover:bg-field-hover hover:text-strong disabled:opacity-50"
            >
              <Trans>Cancel</Trans>
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving || badUrl}
              className="inline-flex h-9 min-w-[116px] items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-on-accent transition-colors hover:enabled:bg-accent-hover disabled:opacity-50"
            >
              <Check size={14} aria-hidden="true" />
              {saving ? <Trans>Saving…</Trans> : <Trans>Save</Trans>}
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
