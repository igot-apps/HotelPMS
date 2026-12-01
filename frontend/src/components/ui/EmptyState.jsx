// Shared "nothing here yet" panel: icon, short title, one hint, and an optional next step.
export default function EmptyState({ icon: Icon, title, children, action, className = '' }) {
  return (
    <div className={`flex flex-col items-center px-6 py-12 text-center ${className}`}>
      {Icon && (
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary-50 text-primary-700 ring-8 ring-primary-50/50">
          <Icon size={24} aria-hidden="true" />
        </span>
      )}
      <p className="font-display text-xl font-semibold text-text">{title}</p>
      {children && <div className="mt-1.5 max-w-sm text-sm text-text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
