'use client';

import { useState, useCallback, useRef, useEffect, useSyncExternalStore } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';
import { useRoom } from '@/context/RoomContext';
import { usePresence } from '@/hooks/usePresence';
import { useIdleTimer } from '@/hooks/useIdleTimer';
import { useThreatEngine } from '@/hooks/useThreatEngine';
import { playTuningStatic } from '@/hooks/useAmbientAudio';
import BootScreen from '@/components/BootScreen';
import TopBar from '@/components/TopBar';
import MossLogo from '@/components/MossLogo';
import RainGlassCanvas from '@/components/RainGlassCanvas';
import InteractiveBackdrop from '@/components/InteractiveBackdrop';
import WorldHotspots from '@/components/WorldHotspots';
import NowPlaying from '@/components/NowPlaying';
import PlayerBar from '@/components/PlayerBar';
import TacticalNavRail, { type TacticalModule } from '@/components/TacticalNavRail';
import TacticalDrawer from '@/components/TacticalDrawer';
import MobileReceiver, { type MobileTab } from '@/components/MobileReceiver';
import Screensaver from '@/components/Screensaver';
import ShutDown from '@/components/ShutDown';
import ContextMenu from '@/components/ContextMenu';
import StartMenu from '@/components/StartMenu';
import Monster from '@/components/Monster';
import BloodOverlay from '@/components/BloodOverlay';
import RoomJoinGate from '@/components/RoomJoinGate';
import RoomToasts from '@/components/RoomToasts';

const emptySubscribe = () => () => {};
const getBootedSnapshot = () => {
  try {
    return Boolean(sessionStorage.getItem('moss-booted'));
  } catch {
    return false;
  }
};
const getServerBootedSnapshot = () => false;

export default function Home() {
  // ---------- boot overlay ----------
  const [bootDismissed, setBootDismissed] = useState(false);
  const bootedInSession = useSyncExternalStore(
    emptySubscribe,
    getBootedSnapshot,
    getServerBootedSnapshot
  );
  const showBoot = !bootDismissed && !bootedInSession;

  const handleBootDone = useCallback(() => {
    setBootDismissed(true);
    try {
      sessionStorage.setItem('moss-booted', '1');
    } catch {}
  }, []);

  // ---------- player, environment & presence ----------
  const { signalShield, importAudioFiles } = usePlayer();
  const { hasToggledFlashlight, cinemaMode } = useEnvironment();
  const {
    inRoom,
    isGuestLocked,
    uploadRoomAudioFiles,
    broadcastThreatEvent,
    registerThreatHandlers,
  } = useRoom();
  const listenerCount = usePresence();
  const [hasInteracted, setHasInteracted] = useState(false);

  // ---------- screensaver ----------
  const { isIdle, dismiss: dismissIdle } = useIdleTimer(90000);

  // ---------- responsive breakpoint (< 768px) ----------
  const [isMobile, setIsMobile] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('playlist');

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // ---------- Zero-Overlap Tactical HUD state ----------
  const [activeModule, setActiveModule] = useState<TacticalModule | null>('tapes');
  const lastModuleRef = useRef<TacticalModule>('tapes');
  const [scopeOpen, setScopeOpen] = useState(true);

  const handleSelectModule = useCallback((mod: TacticalModule) => {
    lastModuleRef.current = mod;
    setActiveModule((prev) => (prev === mod ? null : mod));
  }, []);

  const handleToggleCollapse = useCallback(() => {
    setActiveModule((prev) => (prev ? null : lastModuleRef.current));
  }, []);

  // ---------- Global drag-and-drop audio upload ----------
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const dragDepthRef = useRef(0);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFile(true);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFile(false);
    }
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);

      interface WebkitEntry {
        isFile: boolean;
        isDirectory: boolean;
        file?: (cb: (file: File) => void, err?: (err: unknown) => void) => void;
        createReader?: () => {
          readEntries: (cb: (entries: WebkitEntry[]) => void, err?: (err: unknown) => void) => void;
        };
      }

      const collectFromEntry = async (entry: WebkitEntry): Promise<File[]> => {
        if (entry.isFile && entry.file) {
          return await new Promise<File[]>((resolve) => {
            entry.file!(
              (file) => resolve([file]),
              () => resolve([])
            );
          });
        }
        if (entry.isDirectory && entry.createReader) {
          const reader = entry.createReader();
          const allEntries: WebkitEntry[] = [];
          while (true) {
            const batch = await new Promise<WebkitEntry[]>((resolve) => {
              reader.readEntries(
                (items) => resolve(items),
                () => resolve([])
              );
            });
            if (batch.length === 0) break;
            allEntries.push(...batch);
          }
          const nested = await Promise.all(allEntries.map(collectFromEntry));
          return nested.flat();
        }
        return [];
      };

      let droppedFiles: File[] = [];
      const items = e.dataTransfer?.items;
      if (items && items.length > 0) {
        const entries: WebkitEntry[] = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i] as DataTransferItem & {
            webkitGetAsEntry?: () => WebkitEntry | null;
          };
          const entry = item.webkitGetAsEntry?.();
          if (entry) entries.push(entry);
        }
        if (entries.length > 0) {
          const collected = await Promise.all(entries.map(collectFromEntry));
          droppedFiles = collected.flat();
        }
      }

      if (droppedFiles.length === 0 && e.dataTransfer?.files?.length) {
        droppedFiles = Array.from(e.dataTransfer.files);
      }

      if (droppedFiles.length > 0) {
        if (isGuestLocked) {
          return;
        }
        const res = inRoom
          ? await uploadRoomAudioFiles(droppedFiles)
          : await importAudioFiles(droppedFiles);
        if (res.added > 0) {
          playTuningStatic();
          if (isMobile) setMobileTab('playlist');
          else setActiveModule('tapes');
        }
      }
    },
    [inRoom, isGuestLocked, uploadRoomAudioFiles, importAudioFiles, isMobile]
  );

  const handleOpenSquad = useCallback(() => {
    if (isMobile) setMobileTab('squad');
    else {
      lastModuleRef.current = 'squad';
      setActiveModule('squad');
    }
  }, [isMobile]);

  // ---------- UI overlays ----------
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [shutDown, setShutDown] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const desktopRef = useRef<HTMLDivElement>(null);
  const wallpaperRef = useRef<HTMLDivElement>(null);

  // ---------- THREAT & SIGNAL INTRUSION ENGINE ----------
  const {
    threatLevel,
    signalIntegrity,
    glitchState,
    subtitleGlitchText,
    breachActive,
    stalkerSpot,
    registerInteraction,
    provokeBreach,
    purgeSignal,
    nudgeThreat,
    nudgeThreatGentle,
    triggerBreach,
    completeBreach,
    applyRemoteThreat,
  } = useThreatEngine(showBoot || shutDown, {
    suppressRandom: inRoom,
    onHostThreatEvent: broadcastThreatEvent,
  });

  useEffect(() => {
    registerThreatHandlers({ applyRemoteThreat });
    return () => registerThreatHandlers(null);
  }, [registerThreatHandlers, applyRemoteThreat]);

  const handleGlobalClick = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.closest('button') ||
        target.closest('input') ||
        target.closest('[role="button"]')
      ) {
        setHasInteracted(true);
        registerInteraction();
      }
    },
    [registerInteraction]
  );

  // Context menu
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const handleRefresh = useCallback(() => {
    setContextMenu(null);
  }, []);

  // Weather
  const [weather, setWeather] = useState({ temp: '--', condition: '...' });
  useEffect(() => {
    fetch('/api/weather')
      .then((r) => r.json())
      .then(setWeather)
      .catch(() => {});
  }, []);

  const isSubtitleCorrupt = !signalShield && glitchState === 'subtitle';
  const showCctvIntrusion = !signalShield && (glitchState === 'cctv_shadow' || threatLevel === 2);

  return (
    <div
      ref={desktopRef}
      className="relative w-screen h-screen overflow-hidden select-none bg-qz-bg"
      onContextMenu={handleContextMenu}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={(e) => {
        handleGlobalClick(e);
        setContextMenu(null);
        setStartMenuOpen(false);
      }}
    >
      {/* ===== 1. FALLBACK WALLPAPER -> WEBGL2 RAIN-ON-GLASS -> FOREGROUND CANVAS ===== */}
      <div
        ref={wallpaperRef}
        className="moss-wallpaper absolute inset-0 bg-cover bg-center bg-no-repeat"
      />

      <RainGlassCanvas
        threatLevel={threatLevel}
        signalIntegrity={signalIntegrity}
      />

      <InteractiveBackdrop
        wallpaperRef={wallpaperRef}
        threatLevel={threatLevel}
        signalIntegrity={signalIntegrity}
        signalShield={signalShield}
      />

      {/* ===== 2. TLOU QUARANTINE MONITOR OVERLAYS ===== */}
      <div className="absolute inset-0 vignette pointer-events-none z-[1]" />
      {threatLevel >= 2 && !signalShield && (
        <div className="absolute inset-0 dread-vignette pointer-events-none z-[2] transition-opacity duration-700" />
      )}
      <div className="absolute inset-0 crack-overlay pointer-events-none z-[1] opacity-65" />
      <div className="absolute inset-0 crt-scanlines pointer-events-none z-[1] opacity-25" />
      <div className="absolute inset-0 film-grain pointer-events-none z-[1]" />

      {/* ===== 2B. DIEGETIC INTERACTIVE WORLD HOTSPOTS ===== */}
      <WorldHotspots onCctvSweep={nudgeThreatGentle} />

      {/* ===== 3. TOP TELEMETRY BAR ===== */}
      <TopBar
        weather={weather}
        listenerCount={listenerCount}
        threatLevel={threatLevel}
        signalIntegrity={signalIntegrity}
        glitchState={glitchState}
        onPurgeSignal={purgeSignal}
        onOpenSquad={handleOpenSquad}
      />

      {/* ===== 4. COMPACT ANIMATED MOSS EMBLEM ===== */}
      <MossLogo
        isSubtitleCorrupt={isSubtitleCorrupt}
        subtitleGlitchText={subtitleGlitchText}
      />

      {/* ===== 5. ZERO-OVERLAP LEFT RAIL & DOCKED DRAWER (Desktop >= 768px) ===== */}
      <TacticalNavRail
        activeModule={activeModule}
        onSelectModule={handleSelectModule}
        onToggleCollapse={handleToggleCollapse}
      />

      <TacticalDrawer
        activeModule={activeModule}
        onClose={() => setActiveModule(null)}
        onCorruptDecrypt={nudgeThreat}
      />

      {/* ===== 6. HANDHELD FIELD RECEIVER (< 768px) ===== */}
      <MobileReceiver
        activeTab={mobileTab}
        onTabChange={setMobileTab}
        onCorruptDecrypt={nudgeThreat}
      />

      {/* ===== 7. CORDYCEPS STALKER SILHOUETTE & ANALOG BREACH ===== */}
      <Monster
        visible={!signalShield && threatLevel === 2 && !breachActive}
        spotIndex={stalkerSpot}
        onTriggerBreach={triggerBreach}
      />

      <BloodOverlay active={breachActive && !signalShield} onFinished={completeBreach} />

      {/* ===== 8. RIGHT COLLAPSIBLE MONITOR BAY / MOBILE SCOPE ===== */}
      <div
        className={
          isMobile && mobileTab === 'feed'
            ? 'fixed top-[70px] left-2.5 right-2.5 z-35'
            : ''
        }
      >
        <NowPlaying
          isOpen={scopeOpen}
          isMobile={isMobile}
          mobileFeedActive={mobileTab === 'feed'}
          cctvIntrusion={showCctvIntrusion}
          onClose={() => setScopeOpen(false)}
        />
      </div>

      {/* ===== 8B. AMBIENT INTERACTION HINT STRIP ===== */}
      {!cinemaMode && (
        <div
          className={`hidden md:flex fixed bottom-16 left-0 right-0 justify-center pointer-events-none z-15 transition-opacity duration-700 ${
            hasInteracted || hasToggledFlashlight ? 'opacity-15' : 'opacity-60'
          }`}
        >
          <p className="px-3 py-0.5 bg-qz-bg/45 backdrop-blur-xs border border-moss-dim/30 rounded-xs font-mono text-[9px] tracking-widest text-bone/80 uppercase">
            [F] LIGHT &nbsp;&bull;&nbsp; [C] CINEMA &nbsp;&bull;&nbsp; DROP MP3 OR FOLDER ANYWHERE
          </p>
        </div>
      )}

      {/* ===== 9. UNIFIED BROADCAST DECK ===== */}
      <PlayerBar
        onStartClick={(e) => {
          e.stopPropagation();
          setStartMenuOpen((p) => !p);
        }}
        onToggleMixer={() => {
          if (isMobile) setMobileTab('mixer');
          else handleSelectModule('mixer');
        }}
        onToggleFeed={() => {
          if (isMobile) setMobileTab('feed');
          else setScopeOpen((prev) => !prev);
        }}
        isFeedOpen={isMobile ? mobileTab === 'feed' : scopeOpen}
        isMixerOpen={isMobile ? mobileTab === 'mixer' : activeModule === 'mixer'}
      />

      {/* ===== 10. GLOBAL DRAG-AND-DROP AUDIO OVERLAY ===== */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-[95] bg-qz-bg/85 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none">
          <div className="relative max-w-lg w-full border-2 border-dashed border-moss-bright bg-qz-surface/95 p-10 text-center rounded-sm shadow-[0_0_50px_rgba(0,0,0,0.9)]">
            <div className="corner-bracket top-left" />
            <div className="corner-bracket top-right" />
            <div className="corner-bracket bottom-left" />
            <div className="corner-bracket bottom-right" />
            <div className="absolute inset-0 crt-scanlines opacity-40 pointer-events-none" />
            <p className="font-mono text-[10px] tracking-widest text-moss uppercase mb-2">
              TAPE SPLICE INBOUND // QZ-07
            </p>
            <p className="font-display text-2xl md:text-3xl tracking-wide text-bone uppercase">
              {isGuestLocked
                ? 'HOST LOCKED // UPLOADS DISABLED'
                : inRoom
                  ? 'DROP AUDIO TAPE TO SHARE IN ROOM'
                  : 'DROP AUDIO TAPE TO SPLICE INTO ARCHIVE'}
            </p>
            <p className="mt-2 font-mono text-[11px] text-bone/65 uppercase tracking-wider">
              MP3 &bull; FLAC &bull; OPUS &bull; WAV &bull; OGG &bull; M4A &bull; FOLDERS
            </p>
          </div>
        </div>
      )}

      {/* ===== 11. START MENU ===== */}
      {startMenuOpen && (
        <StartMenu
          onProvokeBreach={provokeBreach}
          onShutDown={() => {
            setShutDown(true);
            setStartMenuOpen(false);
          }}
          onClose={() => setStartMenuOpen(false)}
        />
      )}

      {/* ===== 12. CONTEXT MENU ===== */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          signalShield={signalShield}
          onRefresh={handleRefresh}
          onProvokeBreach={provokeBreach}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* ===== 13. SCREENSAVER ===== */}
      {isIdle && !shutDown && <Screensaver onDismiss={dismissIdle} />}

      {/* ===== 14. SHUT DOWN SCREEN ===== */}
      {shutDown && <ShutDown onReturn={() => setShutDown(false)} />}

      {/* ===== 14B. DIEGETIC ROOM TOAST QUEUE ===== */}
      <RoomToasts />

      {/* ===== 14C. SHARED ROOM JOIN GATE ===== */}
      <RoomJoinGate ready={!showBoot && !shutDown} />

      {/* ===== 15. BOOT SCREEN OVERLAY ===== */}
      {showBoot && <BootScreen onDone={handleBootDone} />}
    </div>
  );
}
