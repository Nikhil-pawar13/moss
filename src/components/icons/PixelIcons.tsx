import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function PixelSvg({ size = 16, children, className = '', ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...rest}
    >
      {children}
    </svg>
  );
}

export function HomeIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="7" y="2" width="2" height="2" />
      <rect x="5" y="4" width="6" height="2" />
      <rect x="3" y="6" width="10" height="2" />
      <rect x="3" y="8" width="3" height="6" />
      <rect x="10" y="8" width="3" height="6" />
      <rect x="6" y="8" width="4" height="2" />
    </PixelSvg>
  );
}

export function LibraryIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="2" width="2" height="12" />
      <rect x="6" y="2" width="2" height="12" />
      <rect x="10" y="3" width="2" height="11" />
      <rect x="12" y="5" width="2" height="9" />
    </PixelSvg>
  );
}

export function AlbumsIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="2" width="12" height="12" />
      <rect x="4" y="4" width="8" height="8" fill="var(--bg-base)" />
      <rect x="5" y="5" width="6" height="6" />
      <rect x="7" y="7" width="2" height="2" fill="var(--bg-base)" />
    </PixelSvg>
  );
}

export function ArtistsIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="6" y="2" width="4" height="4" />
      <rect x="5" y="3" width="6" height="2" />
      <rect x="4" y="8" width="8" height="2" />
      <rect x="3" y="10" width="10" height="4" />
    </PixelSvg>
  );
}

export function PlaylistsIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="3" width="8" height="2" />
      <rect x="2" y="7" width="8" height="2" />
      <rect x="2" y="11" width="5" height="2" />
      <rect x="11" y="9" width="2" height="5" />
      <rect x="9" y="11" width="6" height="2" />
    </PixelSvg>
  );
}

export function HeartOutlineIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="3" y="3" width="3" height="2" />
      <rect x="10" y="3" width="3" height="2" />
      <rect x="2" y="5" width="2" height="3" />
      <rect x="6" y="5" width="4" height="2" />
      <rect x="12" y="5" width="2" height="3" />
      <rect x="3" y="8" width="2" height="2" />
      <rect x="11" y="8" width="2" height="2" />
      <rect x="5" y="10" width="2" height="2" />
      <rect x="9" y="10" width="2" height="2" />
      <rect x="7" y="12" width="2" height="2" />
    </PixelSvg>
  );
}

export function HeartFilledIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="3" y="3" width="4" height="2" />
      <rect x="9" y="3" width="4" height="2" />
      <rect x="2" y="5" width="12" height="3" />
      <rect x="3" y="8" width="10" height="2" />
      <rect x="5" y="10" width="6" height="2" />
      <rect x="7" y="12" width="2" height="2" />
    </PixelSvg>
  );
}

export function SettingsIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="7" y="1" width="2" height="3" />
      <rect x="7" y="12" width="2" height="3" />
      <rect x="1" y="7" width="3" height="2" />
      <rect x="12" y="7" width="3" height="2" />
      <rect x="3" y="3" width="2" height="2" />
      <rect x="11" y="3" width="2" height="2" />
      <rect x="3" y="11" width="2" height="2" />
      <rect x="11" y="11" width="2" height="2" />
      <rect x="4" y="4" width="8" height="8" />
      <rect x="6" y="6" width="4" height="4" fill="var(--bg-surface)" />
    </PixelSvg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="4" y="2" width="5" height="2" />
      <rect x="2" y="4" width="2" height="5" />
      <rect x="9" y="4" width="2" height="5" />
      <rect x="4" y="9" width="5" height="2" />
      <rect x="9" y="9" width="2" height="2" />
      <rect x="11" y="11" width="2" height="2" />
      <rect x="12" y="12" width="2" height="2" />
    </PixelSvg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="4" y="2" width="2" height="12" />
      <rect x="6" y="3" width="2" height="10" />
      <rect x="8" y="4" width="2" height="8" />
      <rect x="10" y="6" width="2" height="4" />
      <rect x="12" y="7" width="1" height="2" />
    </PixelSvg>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="3" y="2" width="4" height="12" />
      <rect x="9" y="2" width="4" height="12" />
    </PixelSvg>
  );
}

export function PrevIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="3" y="2" width="2" height="12" />
      <rect x="11" y="2" width="2" height="12" />
      <rect x="9" y="4" width="2" height="8" />
      <rect x="7" y="6" width="2" height="4" />
      <rect x="5" y="7" width="2" height="2" />
    </PixelSvg>
  );
}

export function NextIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="11" y="2" width="2" height="12" />
      <rect x="3" y="2" width="2" height="12" />
      <rect x="5" y="4" width="2" height="8" />
      <rect x="7" y="6" width="2" height="4" />
      <rect x="9" y="7" width="2" height="2" />
    </PixelSvg>
  );
}

export function ShuffleIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="4" width="4" height="2" />
      <rect x="6" y="6" width="2" height="2" />
      <rect x="8" y="8" width="2" height="2" />
      <rect x="10" y="10" width="4" height="2" />
      <rect x="12" y="8" width="2" height="2" />
      <rect x="2" y="10" width="4" height="2" />
      <rect x="8" y="6" width="2" height="2" />
      <rect x="10" y="4" width="4" height="2" />
      <rect x="12" y="2" width="2" height="2" />
    </PixelSvg>
  );
}

export function RepeatIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="4" width="10" height="2" />
      <rect x="10" y="2" width="2" height="2" />
      <rect x="12" y="4" width="2" height="2" />
      <rect x="12" y="6" width="2" height="6" />
      <rect x="4" y="10" width="8" height="2" />
      <rect x="4" y="12" width="2" height="2" />
      <rect x="2" y="10" width="2" height="2" />
      <rect x="2" y="6" width="2" height="4" />
    </PixelSvg>
  );
}

export function RepeatOneIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="3" width="11" height="2" />
      <rect x="11" y="1" width="2" height="2" />
      <rect x="12" y="5" width="2" height="7" />
      <rect x="3" y="11" width="10" height="2" />
      <rect x="3" y="13" width="2" height="2" />
      <rect x="2" y="5" width="2" height="6" />
      <rect x="7" y="6" width="2" height="4" />
      <rect x="6" y="7" width="1" height="1" />
    </PixelSvg>
  );
}

export function VolumeHighIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="6" width="3" height="4" />
      <rect x="5" y="4" width="2" height="8" />
      <rect x="7" y="2" width="2" height="12" />
      <rect x="10" y="5" width="2" height="6" />
      <rect x="13" y="3" width="1" height="10" />
    </PixelSvg>
  );
}

export function VolumeLowIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="6" width="3" height="4" />
      <rect x="5" y="4" width="2" height="8" />
      <rect x="7" y="2" width="2" height="12" />
      <rect x="11" y="6" width="2" height="4" />
    </PixelSvg>
  );
}

export function VolumeMuteIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="6" width="3" height="4" />
      <rect x="5" y="4" width="2" height="8" />
      <rect x="7" y="2" width="2" height="12" />
      <rect x="10" y="6" width="2" height="2" />
      <rect x="13" y="6" width="2" height="2" />
      <rect x="12" y="7" width="1" height="2" />
      <rect x="10" y="9" width="2" height="2" />
      <rect x="13" y="9" width="2" height="2" />
    </PixelSvg>
  );
}

export function QueueIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="3" width="12" height="2" />
      <rect x="2" y="7" width="12" height="2" />
      <rect x="2" y="11" width="8" height="2" />
      <rect x="12" y="10" width="2" height="4" />
    </PixelSvg>
  );
}

export function ExpandIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="9" y="2" width="5" height="2" />
      <rect x="12" y="4" width="2" height="3" />
      <rect x="10" y="4" width="2" height="2" />
      <rect x="2" y="9" width="2" height="5" />
      <rect x="4" y="12" width="3" height="2" />
      <rect x="4" y="10" width="2" height="2" />
    </PixelSvg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="3" y="3" width="2" height="2" />
      <rect x="5" y="5" width="2" height="2" />
      <rect x="7" y="7" width="2" height="2" />
      <rect x="9" y="9" width="2" height="2" />
      <rect x="11" y="11" width="2" height="2" />
      <rect x="11" y="3" width="2" height="2" />
      <rect x="9" y="5" width="2" height="2" />
      <rect x="5" y="9" width="2" height="2" />
      <rect x="3" y="11" width="2" height="2" />
    </PixelSvg>
  );
}

export function VisualizerIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="8" width="2" height="6" />
      <rect x="5" y="4" width="2" height="10" />
      <rect x="8" y="6" width="2" height="8" />
      <rect x="11" y="2" width="2" height="12" />
    </PixelSvg>
  );
}

export function MoreIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="7" width="2" height="2" />
      <rect x="7" y="7" width="2" height="2" />
      <rect x="12" y="7" width="2" height="2" />
    </PixelSvg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="6" y="2" width="4" height="2" />
      <rect x="2" y="4" width="12" height="2" />
      <rect x="4" y="6" width="8" height="8" />
      <rect x="6" y="8" width="1" height="4" fill="var(--bg-surface)" />
      <rect x="9" y="8" width="1" height="4" fill="var(--bg-surface)" />
    </PixelSvg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="7" y="2" width="2" height="12" />
      <rect x="2" y="7" width="12" height="2" />
    </PixelSvg>
  );
}

export function FolderIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="3" width="5" height="2" />
      <rect x="2" y="5" width="12" height="8" />
      <rect x="4" y="7" width="8" height="4" fill="var(--bg-surface)" />
    </PixelSvg>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="4" y="2" width="7" height="2" />
      <rect x="11" y="4" width="2" height="3" />
      <rect x="9" y="5" width="5" height="2" />
      <rect x="3" y="9" width="2" height="3" />
      <rect x="5" y="12" width="7" height="2" />
      <rect x="2" y="9" width="5" height="2" />
    </PixelSvg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="12" y="3" width="2" height="2" />
      <rect x="10" y="5" width="2" height="2" />
      <rect x="8" y="7" width="2" height="2" />
      <rect x="6" y="9" width="2" height="2" />
      <rect x="4" y="8" width="2" height="2" />
      <rect x="2" y="6" width="2" height="2" />
    </PixelSvg>
  );
}

export function ArrowUpIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="7" y="3" width="2" height="10" />
      <rect x="5" y="5" width="2" height="2" />
      <rect x="9" y="5" width="2" height="2" />
      <rect x="3" y="7" width="2" height="2" />
      <rect x="11" y="7" width="2" height="2" />
    </PixelSvg>
  );
}

export function ArrowDownIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="7" y="3" width="2" height="10" />
      <rect x="5" y="9" width="2" height="2" />
      <rect x="9" y="9" width="2" height="2" />
      <rect x="3" y="7" width="2" height="2" />
      <rect x="11" y="7" width="2" height="2" />
    </PixelSvg>
  );
}

export function BackIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="3" y="7" width="10" height="2" />
      <rect x="5" y="5" width="2" height="2" />
      <rect x="5" y="9" width="2" height="2" />
      <rect x="7" y="3" width="2" height="2" />
      <rect x="7" y="11" width="2" height="2" />
    </PixelSvg>
  );
}

export function DiscIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="4" y="2" width="8" height="2" />
      <rect x="2" y="4" width="12" height="8" />
      <rect x="4" y="12" width="8" height="2" />
      <rect x="5" y="5" width="6" height="6" fill="var(--bg-base)" />
      <rect x="7" y="7" width="2" height="2" />
    </PixelSvg>
  );
}

export function MinimizeIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="3" y="11" width="10" height="2" />
    </PixelSvg>
  );
}

export function MaximizeIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="2" width="12" height="2" />
      <rect x="2" y="12" width="12" height="2" />
      <rect x="2" y="4" width="2" height="8" />
      <rect x="12" y="4" width="2" height="8" />
    </PixelSvg>
  );
}

export function RestoreIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="5" y="2" width="9" height="2" />
      <rect x="12" y="4" width="2" height="7" />
      <rect x="5" y="4" width="2" height="1" />
      <rect x="10" y="9" width="2" height="2" />
      <rect x="2" y="5" width="9" height="2" />
      <rect x="2" y="12" width="9" height="2" />
      <rect x="2" y="7" width="2" height="5" />
      <rect x="9" y="7" width="2" height="5" />
    </PixelSvg>
  );
}

export function CollapseIcon(props: IconProps) {
  return (
    <PixelSvg {...props}>
      <rect x="2" y="9" width="5" height="2" />
      <rect x="5" y="9" width="2" height="5" />
      <rect x="3" y="11" width="2" height="2" />
      <rect x="9" y="5" width="5" height="2" />
      <rect x="9" y="2" width="2" height="5" />
      <rect x="11" y="3" width="2" height="2" />
    </PixelSvg>
  );
}
