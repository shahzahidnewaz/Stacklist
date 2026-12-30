import { useEffect, useRef, useState } from 'react';
import { EpicChip, epicStyle } from './EpicChip';

export interface EpicOption {
  number: number;
  name: string;
}

export function EpicSelect({
  projectKey,
  issueKey,
  epic,
  epics,
  onChoose,
  disabled = false,
}: {
  projectKey: string;
  issueKey: string;
  epic: EpicOption | null;
  epics: EpicOption[];
  onChoose: (epicNumber: number | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const close = () => setOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  function toggle() {
    const box = buttonRef.current?.getBoundingClientRect();
    if (!box) return;
    setOpen((current) => {
      if (current) return false;
      setPosition({
        top: box.bottom + 4,
        left: Math.max(8, Math.min(box.left, window.innerWidth - 248)),
      });
      return true;
    });
  }

  return (
    <span className="flex min-w-0 items-center gap-1">
      {epic && <EpicChip projectKey={projectKey} number={epic.number} name={epic.name} />}

      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-label={`Epic of ${issueKey}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={toggle}
        className={epic ? 'px-1.5 py-0 text-xs text-muted-foreground' : 'epic-chip epic-chip-empty'}
      >
        {epic ? '▾' : '+ Epic'}
      </button>

      {open && position && (
        <ul
          role="listbox"
          aria-label="Epics"
          style={{ top: position.top, left: position.left }}
          onPointerDown={(event) => event.stopPropagation()}
          className="fixed z-50 max-h-64 w-60 overflow-y-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10"
        >
          {epics.length === 0 && (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">
              No epics yet. Make one in the Epic panel.
            </li>
          )}

          {epics.map((item) => (
            <li key={item.number}>
              <button
                type="button"
                role="option"
                aria-selected={item.number === epic?.number}
                onClick={() => {
                  setOpen(false);
                  onChoose(item.number);
                }}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
              >
                <span className="epic-dot" style={epicStyle(item.number)} aria-hidden="true" />
                <span className="truncate">
                  Epic {item.number}: {item.name}
                </span>
              </button>
            </li>
          ))}

          {epic && (
            <li className="border-t border-border">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onChoose(null);
                }}
                className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
              >
                Remove from epic
              </button>
            </li>
          )}
        </ul>
      )}
    </span>
  );
}
