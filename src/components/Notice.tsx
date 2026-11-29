export function Notice({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p role="status" className="rounded-xl bg-slate-800 px-4 py-3 text-sm font-medium text-white">
      {text}
    </p>
  );
}
