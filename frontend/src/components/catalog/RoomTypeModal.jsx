import { useState, useEffect } from 'react';
import { X, Loader2, ImagePlus, Star, Trash2 } from 'lucide-react';
import { createRoomType, updateRoomType, getRoomType } from '../../api/roomTypes';
import { compressPhoto } from '../../lib/compressPhoto';
import { getAmenities } from '../../api/amenities';
import InlineTagSelect from '../ui/InlineTagSelect';
import toast from 'react-hot-toast';

const MAX_ROOM_PHOTOS = 3;

export default function RoomTypeModal({ isOpen, onClose, onSuccess, initialData }) {
  const [isLoading, setIsLoading] = useState(false);
  // Room photos: the first one is the cover guests see first.
  const [photos, setPhotos] = useState([]);
  const [photosStatus, setPhotosStatus] = useState('ready');
  const [photoBusy, setPhotoBusy] = useState(false);
  
  const [amenitiesList, setAmenitiesList] = useState([]);
  const [selectedAmenityIds, setSelectedAmenityIds] = useState([]);
  const [amenityStatus, setAmenityStatus] = useState('loading');
  const [amenityRetry, setAmenityRetry] = useState(0);
  const [amenityCreating, setAmenityCreating] = useState(false);

  const [formData, setFormData] = useState({
    typeName: '',
    description: '',
    basePrice: '',
    maxOccupancy: 1,
    includedGuests: 1,
    extraGuestFee: '',
  });

  useEffect(() => {
    let active = true;
    if (isOpen) {
      setAmenityStatus('loading');
      getAmenities()
        .then(res => { if (active) { setAmenitiesList(res.data.data || []); setAmenityStatus('ready'); } })
        .catch(() => { if (active) setAmenityStatus('error'); });
    }
    return () => { active = false; };
  }, [isOpen, amenityRetry]);
  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setFormData({
          typeName: initialData.typeName || '',
          description: initialData.description || '',
          basePrice: initialData.basePrice || '',
          maxOccupancy: initialData.maxOccupancy || 1,
          includedGuests: initialData.includedGuests || 1,
          extraGuestFee: Number(initialData.extraGuestFee || 0) > 0 ? String(Number(initialData.extraGuestFee)) : '',
        });
        const existingAmenityIds = initialData.amenities?.map(a => a.amenity.amenityId) || [];
        setSelectedAmenityIds(existingAmenityIds);
      } else {
        setFormData({ typeName: '', description: '', basePrice: '', maxOccupancy: 1, includedGuests: 1, extraGuestFee: '' });
        setSelectedAmenityIds([]);
      }
    }
  }, [isOpen, initialData]);

  // Room lists leave photos out, so load them for the type being edited.
  useEffect(() => {
    let active = true;
    if (!isOpen) return undefined;
    if (!initialData?.roomTypeId) { setPhotos([]); setPhotosStatus('ready'); return undefined; }
    setPhotosStatus('loading');
    getRoomType(initialData.roomTypeId)
      .then(res => {
        if (!active) return;
        const type = res.data.data || {};
        setPhotos([...new Set([type.coverImage, ...(Array.isArray(type.galleryImages) ? type.galleryImages : [])].filter(Boolean))].slice(0, MAX_ROOM_PHOTOS));
        setPhotosStatus('ready');
      })
      .catch(() => { if (active) setPhotosStatus('error'); });
    return () => { active = false; };
  }, [isOpen, initialData]);

  const addPhotos = async (event) => {
    const files = Array.from(event.target.files || []).slice(0, MAX_ROOM_PHOTOS - photos.length);
    event.target.value = '';
    if (!files.length) return;
    setPhotoBusy(true);
    try {
      const added = [];
      for (const file of files) added.push(await compressPhoto(file));
      setPhotos(current => [...new Set([...current, ...added])].slice(0, MAX_ROOM_PHOTOS));
    } catch (error) {
      toast.error(error.message || 'Could not add that photo.');
    } finally {
      setPhotoBusy(false);
    }
  };
  const makeCover = (photo) => setPhotos(current => [photo, ...current.filter(item => item !== photo)]);
  const removePhoto = (photo) => setPhotos(current => current.filter(item => item !== photo));

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (amenityStatus !== 'ready' || amenityCreating || photoBusy) return;
    setIsLoading(true);

    try {
      const payload = {
        typeName: formData.typeName,
        description: formData.description,
        basePrice: parseFloat(formData.basePrice),
        maxOccupancy: parseInt(formData.maxOccupancy),
        includedGuests: Math.min(parseInt(formData.includedGuests) || 1, parseInt(formData.maxOccupancy) || 1),
        extraGuestFee: parseFloat(formData.extraGuestFee) || 0,
        amenityIds: selectedAmenityIds, 
        // Only send photos once the existing ones have loaded, so a failed load never wipes them.
        ...(photosStatus === 'ready' && { photos }),
      };

      if (initialData) {
        await updateRoomType(initialData.roomTypeId, payload);
        toast.success('Room type updated successfully!');
      } else {
        await createRoomType(payload);
        toast.success('Room type created successfully!');
      }

      onSuccess();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save room type');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    // 🌟 FIX: Changed to items-start and overflow-y-auto so the dropdown doesn't get clipped!
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto py-10">
      
      {/* 🌟 FIX: Removed overflow-hidden and max-h so the dropdown can escape the box */}
      <div className="bg-surface w-full max-w-lg rounded-xl shadow-xl border border-border">
        
        <div className="p-6 border-b border-border flex justify-between items-center">
          <h2 className="text-xl font-bold text-text">
            {initialData ? 'Edit Room Type' : 'Add New Room Type'}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-secondary-100 text-text-muted transition">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label className="block text-sm font-semibold text-text mb-1.5">Type Name *</label>
            <input
              type="text"
              name="typeName"
              value={formData.typeName}
              onChange={handleChange}
              required
              placeholder="e.g., Deluxe Suite"
              className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-text mb-1.5">Base Price (GHS) *</label>
              <input
                type="number"
                name="basePrice"
                value={formData.basePrice}
                onChange={handleChange}
                required
                min="0"
                step="0.01"
                placeholder="0.00"
                className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-text mb-1.5">Max guests *</label>
              <input
                type="number"
                name="maxOccupancy"
                value={formData.maxOccupancy}
                onChange={handleChange}
                required
                min="1"
                max="20"
                className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition"
              />
            </div>
          </div>

          <fieldset className="rounded-xl border border-border p-4">
            <legend className="px-1 text-sm font-semibold text-text">Extra guest policy</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="includedGuests" className="block text-sm font-semibold text-text mb-1.5">Guests included in price</label>
                <input
                  id="includedGuests"
                  type="number"
                  name="includedGuests"
                  value={formData.includedGuests}
                  onChange={handleChange}
                  required
                  min="1"
                  max={formData.maxOccupancy || 1}
                  className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition"
                />
              </div>
              <div>
                <label htmlFor="extraGuestFee" className="block text-sm font-semibold text-text mb-1.5">Extra guest fee per night (GHS)</label>
                <input
                  id="extraGuestFee"
                  type="number"
                  name="extraGuestFee"
                  value={formData.extraGuestFee}
                  onChange={handleChange}
                  min="0"
                  step="0.01"
                  placeholder="0.00 = free"
                  className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition"
                />
              </div>
            </div>
            <p className="mt-2 text-xs text-text-muted">
              {(() => {
                const max = parseInt(formData.maxOccupancy) || 1;
                const included = Math.min(parseInt(formData.includedGuests) || 1, max);
                const fee = parseFloat(formData.extraGuestFee) || 0;
                if (max <= included) return `Up to ${max} ${max === 1 ? 'guest' : 'guests'}, all included in the price.`;
                return `Up to ${max} guests. The price covers ${included}; ${fee > 0 ? `each extra guest pays GHS ${fee.toFixed(2)} per night, added to the booking automatically.` : 'extra guests stay free.'}`;
              })()}
            </p>
          </fieldset>

          <div>
            <label className="block text-sm font-semibold text-text mb-1.5">Description</label>
            <textarea
              name="description"
              value={formData.description}
              onChange={handleChange}
              rows="3"
              placeholder="Brief description of the room type..."
              className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition resize-none"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <label className="block text-sm font-semibold text-text">Room photos</label>
              <span className="text-xs text-text-muted">{photos.length} / {MAX_ROOM_PHOTOS}</span>
            </div>
            {photosStatus === 'loading' ? (
              <div role="status" className="rounded-lg border border-border p-3 text-sm text-text-muted">Loading room photos…</div>
            ) : photosStatus === 'error' ? (
              <div role="status" className="rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">Could not load this room's photos. Saving now keeps the photos it already has.</div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {photos.map((photo, index) => (
                    <div key={photo.slice(-40) + index} className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-background">
                      <img src={photo} alt={`Room photo ${index + 1}`} className="h-full w-full object-cover" />
                      {index === 0 && <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 shadow"><Star size={10} fill="currentColor" /> Cover</span>}
                      <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-gradient-to-t from-black/60 to-transparent p-1.5">
                        {index !== 0 ? <button type="button" onClick={() => makeCover(photo)} className="min-h-8 rounded-md bg-white/95 px-2 text-[11px] font-semibold text-text">Make cover</button> : <span />}
                        <button type="button" onClick={() => removePhoto(photo)} aria-label={`Remove room photo ${index + 1}`} className="flex min-h-8 min-w-8 items-center justify-center rounded-md bg-white/95 text-danger-600"><Trash2 size={14} /></button>
                      </div>
                    </div>
                  ))}
                  {photos.length < MAX_ROOM_PHOTOS && (
                    <label className={`flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border text-xs font-semibold text-text-muted transition hover:border-primary-400 hover:text-primary-700 ${photoBusy ? 'pointer-events-none opacity-60' : ''}`}>
                      {photoBusy ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} />}
                      {photoBusy ? 'Preparing…' : 'Add photo'}
                      <input type="file" accept="image/*" multiple className="sr-only" onChange={addPhotos} disabled={photoBusy} />
                    </label>
                  )}
                </div>
                <p className="mt-2 text-xs text-text-muted">Guests see these on your booking website. The first photo is the cover. Photos are resized before saving.</p>
              </>
            )}
          </div>

          {/* 🌟 INLINE TAGGING COMPONENT FOR AMENITIES */}
          {amenityStatus === 'ready' ? <InlineTagSelect
            label="Room Amenities"
            options={amenitiesList}
            selectedIds={selectedAmenityIds}
            onChange={setSelectedAmenityIds}
            onBusyChange={setAmenityCreating}
            onCreateNew={(newAmenity) => setAmenitiesList(prev => prev.some(a => a.amenityId === newAmenity.amenityId) ? prev : [...prev, newAmenity])}
          /> : <div role="status" className="rounded-lg border border-border p-3 text-sm text-text-muted">{amenityStatus === 'loading' ? 'Loading room amenities…' : <>Could not load amenities. <button type="button" className="min-h-11 px-2 font-semibold text-primary-700" onClick={() => setAmenityRetry(value => value + 1)}>Try again</button></>}</div>}

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-semibold text-text bg-surface border border-border rounded-lg hover:bg-secondary-100 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading || amenityStatus !== 'ready' || amenityCreating || photoBusy || photosStatus === 'loading'}
              className="px-5 py-2.5 text-sm font-semibold text-text-inverted bg-primary-600 rounded-lg hover:bg-primary-700 transition disabled:opacity-50 flex items-center gap-2"
            >
              {isLoading && <Loader2 className="animate-spin" size={16} />}
              {initialData ? 'Update Room Type' : 'Create Room Type'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
