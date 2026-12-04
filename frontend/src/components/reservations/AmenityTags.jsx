// What a room type includes (AC, breakfast, Wi-Fi…), set by the manager in Rooms & Inventory.
export default function AmenityTags({ roomType, max = 4, className = '' }) {
  const names = (roomType?.amenities || []).map(item => item.amenity?.name).filter(Boolean);
  if (!names.length) return null;
  const extra = names.length - max;
  return (
    <ul className={`flex flex-wrap gap-1 ${className}`} aria-label="Room includes" title={names.join(', ')}>
      {names.slice(0, max).map(name => <li key={name} className="rounded-full bg-secondary-50 px-2 py-0.5 text-[11px] font-medium text-text-muted">{name}</li>)}
      {extra > 0 && <li className="rounded-full bg-secondary-50 px-2 py-0.5 text-[11px] font-medium text-text-muted">+{extra} more</li>}
    </ul>
  );
}
