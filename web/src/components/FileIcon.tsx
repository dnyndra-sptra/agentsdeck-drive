import type { ReactNode } from 'react';
import { clsx } from 'clsx';
import { categoryOf, extBadge, type FileCategory } from '../lib/filetypes';
import type { NodeItem } from '../lib/types';

const COLORS: Record<Exclude<FileCategory, 'folder'>, string> = {
  word: '#185ABD',
  excel: '#107C41',
  ppt: '#C43E1C',
  pdf: '#D9383A',
  archive: '#D97706',
  image: '#0E9F8A',
  video: '#7C3AED',
  audio: '#0284C7',
  code: '#334155',
  text: '#64748B',
  design: '#DB2777',
  font: '#6366F1',
  executable: '#475569',
  data: '#0F766E',
  other: '#94A3B8',
};

const FONT = "'Inter Variable', Inter, system-ui, sans-serif";

function Page({ color, children }: { color: string; children?: ReactNode }) {
  return (
    <>
      <path
        d="M4.8 1h16.7L30 9.6V36.3A2.7 2.7 0 0 1 27.3 39H4.8A3.8 3.8 0 0 1 1 35.2V4.8A3.8 3.8 0 0 1 4.8 1Z"
        fill={color}
      />
      <path d="M21.5 1 30 9.6h-5.6a2.9 2.9 0 0 1-2.9-2.9V1Z" fill="#fff" fillOpacity="0.36" />
      <rect x="1" y="1" width="29" height="38" rx="3.5" fill="none" stroke="#000" strokeOpacity="0.06" />
      {children}
    </>
  );
}

function Letter({ ch, size = 15, y = 30 }: { ch: string; size?: number; y?: number }) {
  return (
    <text
      x="15.4"
      y={y}
      textAnchor="middle"
      fontFamily={FONT}
      fontWeight="700"
      fontSize={size}
      fill="#fff"
      letterSpacing="-0.5"
    >
      {ch}
    </text>
  );
}

function glyph(cat: Exclude<FileCategory, 'folder'>, ext: string, name: string): ReactNode {
  switch (cat) {
    case 'word':
      return <Letter ch="W" />;
    case 'excel':
      return <Letter ch="X" />;
    case 'ppt':
      return <Letter ch="P" />;
    case 'pdf':
      return (
        <text
          x="15.4"
          y="28.4"
          textAnchor="middle"
          fontFamily={FONT}
          fontWeight="700"
          fontSize="8.6"
          fill="#fff"
          letterSpacing="0.1"
        >
          PDF
        </text>
      );
    case 'archive':
      return (
        <>
          <line x1="16" y1="15" x2="16" y2="32" stroke="#fff" strokeWidth="1.7" strokeDasharray="2.4 2.6" />
          <rect x="14.2" y="11.6" width="3.6" height="5.2" rx="1.2" fill="#fff" />
        </>
      );
    case 'image':
      return (
        <>
          <circle cx="11.3" cy="19.6" r="2.3" fill="#fff" />
          <path d="M5.6 32.2 11.4 24l3.8 4.5 2.9-3.1 5.5 6.8Z" fill="#fff" />
        </>
      );
    case 'video':
      return (
        <path
          d="M12.2 18.9 22 24.8l-9.8 6V18.9Z"
          fill="#fff"
          stroke="#fff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      );
    case 'audio':
      return (
        <>
          <rect x="7.4" y="21.2" width="2.5" height="6.2" rx="1.25" fill="#fff" />
          <rect x="11.6" y="18" width="2.5" height="12.6" rx="1.25" fill="#fff" />
          <rect x="15.8" y="19.8" width="2.5" height="9" rx="1.25" fill="#fff" />
          <rect x="20" y="21.8" width="2.5" height="5" rx="1.25" fill="#fff" />
        </>
      );
    case 'code':
      return (
        <g fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11.6 19.4 7 24l4.6 4.6" />
          <path d="M19.4 19.4 24 24l-4.6 4.6" />
          <path d="M17.3 17.6 13.7 30.4" />
        </g>
      );
    case 'text':
      return (
        <>
          <rect x="7.6" y="20.4" width="15.6" height="1.9" rx="0.95" fill="#fff" />
          <rect x="7.6" y="24.4" width="13" height="1.9" rx="0.95" fill="#fff" />
          <rect x="7.6" y="28.4" width="9.4" height="1.9" rx="0.95" fill="#fff" />
        </>
      );
    case 'design':
      return (
        <>
          <path d="M8.6 30.4c1.4-7.6 6.4-11 11.8-11" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="21" cy="19.4" r="2.7" fill="#fff" />
        </>
      );
    case 'font':
      return (
        <text x="15.4" y="29.4" textAnchor="middle" fontFamily={FONT} fontWeight="700" fontSize="13" fill="#fff" letterSpacing="-0.8">
          Aa
        </text>
      );
    case 'executable':
      return (
        <>
          <rect x="8" y="17.8" width="15" height="12.4" rx="2.4" fill="none" stroke="#fff" strokeWidth="2" />
          <line x1="8" y1="22.2" x2="23" y2="22.2" stroke="#fff" strokeWidth="2" />
          <circle cx="11.2" cy="20" r="0.8" fill="#fff" />
          <circle cx="13.8" cy="20" r="0.8" fill="#fff" />
        </>
      );
    case 'data':
      return (
        <text x="15.4" y="28.6" textAnchor="middle" fontFamily={FONT} fontWeight="700" fontSize="10" fill="#fff" letterSpacing="-0.2">
          DB
        </text>
      );
    default: {
      const badge = ext ? extBadge(name) : '';
      if (!badge) {
        return (
          <>
            <rect x="8" y="21" width="14.8" height="1.9" rx="0.95" fill="#fff" />
            <rect x="8" y="25.2" width="10.6" height="1.9" rx="0.95" fill="#fff" />
          </>
        );
      }
      return (
        <text
          x="15.4"
          y="27.8"
          textAnchor="middle"
          fontFamily={FONT}
          fontWeight="700"
          fontSize={badge.length >= 4 ? 6.4 : badge.length === 3 ? 7.6 : 8.8}
          fill="#fff"
        >
          {badge}
        </text>
      );
    }
  }
}

export function FolderIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={(size * 32) / 40}
      viewBox="0 0 40 32"
      aria-hidden="true"
      className={clsx('shrink-0', className)}
    >
      <path
        d="M2 6.2A3.2 3.2 0 0 1 5.2 3h7.9c1.1 0 2.1.5 2.8 1.3l2.1 2.5H35a3.2 3.2 0 0 1 3.2 3.2v1.4H2Z"
        fill="#DE9E1F"
      />
      <path d="M2 10.6h36.2V27a3.2 3.2 0 0 1-3.2 3.2H5.2A3.2 3.2 0 0 1 2 27Z" fill="#F4B740" />
      <rect x="2" y="10.6" width="36.2" height="0.9" fill="#fff" fillOpacity="0.3" />
    </svg>
  );
}

export function CategoryIcon({
  category,
  ext,
  name,
  size = 20,
  className,
}: {
  category: FileCategory;
  ext?: string;
  name: string;
  size?: number;
  className?: string;
}) {
  if (category === 'folder') return <FolderIcon size={size} className={className} />;
  const color = COLORS[category] ?? COLORS.other;
  return (
    <svg
      width={size}
      height={(size * 40) / 32}
      viewBox="0 0 32 40"
      aria-hidden="true"
      className={clsx('shrink-0', className)}
    >
      <Page color={color}>{glyph(category as Exclude<FileCategory, 'folder'>, ext || '', name)}</Page>
    </svg>
  );
}

export function FileIcon({
  item,
  size = 19,
  className,
}: {
  item: Pick<NodeItem, 'kind' | 'ext' | 'name'>;
  size?: number;
  className?: string;
}) {
  const cat = categoryOf(item);
  return <CategoryIcon category={cat} ext={item.ext} name={item.name} size={size} className={className} />;
}

/** Row-friendly wrapper that gives folders the same optical height as file icons. */
export function NodeIcon({
  item,
  size = 18,
  className,
}: {
  item: Pick<NodeItem, 'kind' | 'ext' | 'name'>;
  size?: number;
  className?: string;
}) {
  if (item.kind === 'folder') {
    return (
      <span className={clsx('inline-flex w-5 items-center justify-center', className)}>
        <FolderIcon size={size + 4} />
      </span>
    );
  }
  return (
    <span className={clsx('inline-flex w-5 items-center justify-center', className)}>
      <FileIcon item={item} size={size} />
    </span>
  );
}

export function LogoMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={clsx('shrink-0', className)}>
      <rect width="24" height="24" rx="6" fill="var(--c-ink)" />
      <rect x="5" y="5.6" width="14" height="5" rx="1.5" fill="var(--c-canvas)" />
      <rect x="5" y="13" width="14" height="5" rx="1.5" fill="var(--c-canvas)" fillOpacity="0.6" />
      <circle cx="15.6" cy="15.5" r="1" fill="#3B82F6" />
    </svg>
  );
}
