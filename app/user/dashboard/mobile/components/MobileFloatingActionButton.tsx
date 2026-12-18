"use client";

import { useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

interface FabAction {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}

interface MobileFloatingActionButtonProps {
  actions?: FabAction[];
  className?: string;
}

export function MobileFloatingActionButton({
  actions = [],
  className,
}: MobileFloatingActionButtonProps) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);

  if (actions.length === 0) return null;

  return (
    <div
      className={cn("fixed bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] right-5 z-40", className)}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      {/* Keep the menu mounted and independently positioned. Only the compositor
          properties change, so the trigger never moves or waits for a spring. */}
      <div
        id={menuId}
        inert={!open}
        aria-hidden={!open}
        className={cn(
          "absolute bottom-full right-0 mb-3 flex w-max max-w-[calc(100vw-2.5rem)] flex-col items-end gap-3 origin-bottom-right transition-[opacity,transform] ease-out motion-reduce:transition-none",
          open ? "pointer-events-auto opacity-100 duration-150" : "pointer-events-none opacity-0 duration-100",
        )}
        style={{ transform: open ? "translate3d(0,0,0) scale(1)" : "translate3d(0,8px,0) scale(0.96)" }}
      >
        {actions.map((action) => (
          <button
            type="button"
            key={action.label}
            tabIndex={open ? 0 : -1}
            onClick={() => {
              setOpen(false);
              action.onClick();
            }}
            className="flex touch-manipulation items-center gap-2 rounded-full border border-primary/15 bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-md transition-transform duration-100 active:scale-95 motion-reduce:transition-none"
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        ))}
      </div>

      <button
        ref={triggerRef}
        type="button"
        aria-label={open ? "Close actions" : "Open actions"}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((previous) => !previous)}
        className="relative flex size-14 touch-manipulation items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform duration-100 active:scale-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 motion-reduce:transition-none"
        style={{ boxShadow: "0 4px 16px color-mix(in srgb, var(--primary) 40%, transparent)" }}
      >
        <Plus
          aria-hidden="true"
          className="size-6 transition-transform duration-150 ease-out motion-reduce:transition-none"
          style={{ transform: open ? "rotate(45deg)" : "rotate(0deg)" }}
        />
      </button>
    </div>
  );
}
