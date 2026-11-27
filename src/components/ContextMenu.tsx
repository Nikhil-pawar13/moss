'use client';

interface ContextMenuProps {
  x: number;
  y: number;
  signalShield: boolean;
  onRefresh: () => void;
  onProvokeBreach: () => void;
  onClose: () => void;
}

export default function ContextMenu({
  x,
  y,
  signalShield,
  onRefresh,
  onProvokeBreach,
  onClose,
}: ContextMenuProps) {
  return (
    <div
      className="context-menu fixed z-[70] font-mono"
      style={{
        left: Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 800) - 200),
        top: Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 600) - 180),
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="context-menu-item" onClick={onRefresh}>
        <span>↻ Refresh</span>
      </div>
      <div className="context-menu-divider" />
      <div
        className="context-menu-item"
        onClick={() => {
          window.open('/water.txt', '_blank');
          onClose();
        }}
      >
        <span>📄 water.txt</span>
      </div>
      <div className="context-menu-divider" />
      <button
        type="button"
        disabled={signalShield}
        onClick={() => {
          onProvokeBreach();
          onClose();
        }}
        className={`w-full text-left context-menu-item ${
          signalShield ? 'opacity-40 cursor-not-allowed' : 'text-rust hover:text-bone'
        }`}
      >
        <span>⚠ PROVOKE SIGNAL</span>
      </button>
      <div className="context-menu-divider" />
      <div className="context-menu-item" onClick={onClose}>
        <span>✕ Close</span>
      </div>
    </div>
  );
}
