'use client';

import { useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { MAX_NAME } from '@/lib/recents';

/** A text box for a name: Enter or leaving it saves, Escape does not. */
export function NameInput({ value, onDone, className = '' }: { value: string; onDone: (name: string | null) => void; className?: string }) {
  const [text, setText] = useState(value);
  const done = useRef(false); // closing the box also blurs it, which must not save after Escape
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(save && text.trim() !== value ? text : null);
  };
  return (
    <input
      autoFocus
      value={text}
      maxLength={MAX_NAME}
      aria-label="Name"
      placeholder="Leave empty for the automatic name"
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      }}
      className={`min-w-0 rounded border border-accent bg-paper px-2 py-1 text-xs text-ink outline-none ${className}`}
    />
  );
}

/** The open plan's name in the header, with a pencil to change it. */
export default function SavedName({ title, onRename }: { title: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <NameInput
        value={title}
        className="w-56"
        onDone={(n) => {
          setEditing(false);
          if (n !== null) onRename(n);
        }}
      />
    );
  return (
    <button type="button" onClick={() => setEditing(true)} title={`${title} (click to rename)`} aria-label={`Rename ${title}`} className="group flex min-w-0 items-center gap-1.5 text-xs text-on-chrome-2 hover:text-on-chrome">
      <span className="truncate">{title}</span>
      <Pencil className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" />
    </button>
  );
}
