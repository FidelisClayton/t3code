import { Button } from "~/components/ui/button";

// Placeholder until U9 builds "Onde eu estava?".
export function ResumeCard({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-label="Onde eu estava?"
      className="fixed top-16 right-4 z-50 rounded-lg bg-popover p-4 shadow-[var(--shadow-pop)] ring-1 ring-line-strong"
    >
      <p className="mb-3">Onde eu estava?</p>
      <Button variant="outline" onClick={onClose}>
        Fechar
      </Button>
    </div>
  );
}
