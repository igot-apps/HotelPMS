import { useState, useEffect, useRef } from 'react';
import { addDays, defaultToday } from '../../lib/period';
import useServerClock from '../../lib/useServerClock';
import { X, Loader2, AlertCircle, Check, ChevronLeft, ChevronRight, CreditCard, UserPlus, Printer, LogIn } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getAvailableRooms } from '../../api/rooms';
import AmenityTags from './AmenityTags';
import { getGuests, lookupGuestByPhone, createGuest, updateGuest } from '../../api/guests';
import { useAuthStore } from '../../store/authStore';
import toast from 'react-hot-toast';
import ThermalReceiptModal from './ThermalReceiptModal';
import StayNights from '../ui/StayNights';
import PhoneSmsVerify from './PhoneSmsVerify';
import PaymentMethodPicker, { referenceHint, takesReference } from '../payments/PaymentMethodPicker';

const toPhoneInputValue = (phone = '') => {
  const digits = String(phone).replace(/\D/g, '');
  return digits.length === 12 && digits.startsWith('233') ? `0${digits.slice(3)}` : digits;
};

export default function ReservationModal({ isOpen, onClose, onSubmit, isLoading, createdReservation, initialData, smsConfirmation }) {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const propertyId = user?.propertyId;
  const [currentStep, setCurrentStep] = useState(1);
  const [guests, setGuests] = useState([]);
  const [availableRooms, setAvailableRooms] = useState([]);
  const [roomTypeFilter, setRoomTypeFilter] = useState('all');
  const [isFetchingRooms, setIsFetchingRooms] = useState(false);
  
  // Receipt States
  const [showReceipt, setShowReceipt] = useState(false);
  // Booking confirmation SMS: optional, ticked by default.
  const [sendSms, setSendSms] = useState(true);
  
  // Quick Add Guest States
  const [isAddGuestOpen, setIsAddGuestOpen] = useState(false);
  const [isSavingGuest, setIsSavingGuest] = useState(false);
  const [phoneLookup, setPhoneLookup] = useState('');
  const [phoneLookupResult, setPhoneLookupResult] = useState(null);
  const [phoneLookupMessage, setPhoneLookupMessage] = useState('');
  const [guestRequired, setGuestRequired] = useState(false);
  const [sourceRequired, setSourceRequired] = useState(false);
  const [isPhoneLookupLoading, setIsPhoneLookupLoading] = useState(false);
  const [isResolvingPhoneGuest, setIsResolvingPhoneGuest] = useState(false);
  const [matchedGuestName, setMatchedGuestName] = useState('');
  const [isEditingMatchedName, setIsEditingMatchedName] = useState(false);
  const [showNameGuestSearch, setShowNameGuestSearch] = useState(false);
  const phoneLookupRequestRef = useRef(0);
  const lastAutoLookupRef = useRef('');
  const guestPhoneInputRef = useRef(null);
  const [newGuestData, setNewGuestData] = useState({
    fullName: '', phone: '', email: '', idNumber: ''
  });

  // 🌟 CHANGED: guestId → propertyGuestId
  const [formData, setFormData] = useState({
    propertyGuestId: '', checkInDate: '', checkOutDate: '', source: '',
    selectedRooms: [], recordPayment: true, amountPaid: '', paymentMethod: '', gatewayReference: '',
  });

  const guestHasPhone = Boolean(formData.propertyGuestId) && /^0\d{9}$/.test(phoneLookup);

  // Prices agreed with the guest, by room; empty means the hotel price.
  const [prices, setPrices] = useState({});
  const [priceReason, setPriceReason] = useState('');
  const rateOf = (room) => Math.round(Number(prices[room.roomId] ?? room.roomType.basePrice) * 100) / 100;

  // 🚨 DATE HELPERS: Prevent past dates
  useServerClock(); // re-render when the server's date arrives
  const today = defaultToday();
  const autoDatesRef = useRef(null); // the default dates filled in on open, before any change
  const getMinCheckOut = (checkIn) => {
    if (!checkIn) return today;
    const nextDay = new Date(checkIn);
    nextDay.setDate(nextDay.getDate() + 1);
    return nextDay.toISOString().split('T')[0];
  };

  // 🌟 UPDATED: Auto-populate dates and smart-step advancement
  useEffect(() => {
    if (isOpen) {
      const tomorrow = addDays(today, 1);
      
      const initialCheckIn = initialData?.checkInDate || today;
      const initialCheckOut = initialData?.checkOutDate || tomorrow;
      autoDatesRef.current = initialData?.checkInDate ? null : { checkInDate: initialCheckIn, checkOutDate: initialCheckOut };
      
      setSourceRequired(false);
      setFormData({
        propertyGuestId: '', // 🌟 CHANGED
        checkInDate: initialCheckIn, 
        checkOutDate: initialCheckOut, 
        source: '', 
        selectedRooms: [], 
        recordPayment: true, 
        amountPaid: '', 
        paymentMethod: '', 
        gatewayReference: '',
      });
      
      setPrices({});
      setPriceReason('');
      setSendSms(true);
      setCurrentStep(1);
      setPhoneLookup(initialData?.guestPhone ? toPhoneInputValue(initialData.guestPhone) : '');
      lastAutoLookupRef.current = '';
      phoneLookupRequestRef.current += 1;
      setPhoneLookupResult(null);
      setPhoneLookupMessage('');
      setMatchedGuestName('');
      setIsEditingMatchedName(false);
      setShowNameGuestSearch(false);
      // 🌟 Fetch Property Guests (walk-in guests)
      getGuests({ limit: 100 }).then(res => setGuests(res.data.data || [])).catch(err => console.error(err));
    }
  }, [isOpen, initialData]);

  // Opened before the server's date was known (fresh page load): move untouched default dates to the server's date.
  useEffect(() => {
    const auto = autoDatesRef.current;
    if (!isOpen || !auto || auto.checkInDate === today) return;
    const next = { checkInDate: today, checkOutDate: addDays(today, 1) };
    setFormData(prev => (prev.checkInDate === auto.checkInDate && prev.checkOutDate === auto.checkOutDate ? { ...prev, ...next } : prev));
    autoDatesRef.current = next;
  }, [today, isOpen]);

  // 🌟 UPDATED: Auto-select the rooms when Step 2 loads
  useEffect(() => {
    if (currentStep === 1 && isOpen && formData.checkInDate && formData.checkOutDate && propertyId) {
      let stale = false; // quick date taps: only the latest search may update the list
      setIsFetchingRooms(true);
      getAvailableRooms(formData.checkInDate, formData.checkOutDate, propertyId)
        .then(res => {
          if (stale) return;
          const rooms = res.data.data || [];
          setAvailableRooms(rooms);
          
          if (initialData?.roomIds && initialData.roomIds.length > 0) {
            const preSelectedRooms = rooms.filter(room => initialData.roomIds.includes(room.roomId));
            setFormData(prev => ({ ...prev, selectedRooms: preSelectedRooms }));
          } else {
            // Dates changed: keep only the selected rooms that are still free for the new dates.
            setFormData(prev => ({ ...prev, selectedRooms: prev.selectedRooms.filter(selected => rooms.some(room => room.roomId === selected.roomId)) }));
          }
        })
        .catch(err => { if (stale) return; console.error(err); setAvailableRooms([]); })
        .finally(() => { if (!stale) setIsFetchingRooms(false); });
      return () => { stale = true; };
    }
  }, [currentStep, isOpen, formData.checkInDate, formData.checkOutDate, propertyId, initialData]);

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });
  // One tap adds or removes a night; a stay is always at least one night.
  const changeNights = (delta) => {
    const current = formData.checkOutDate > formData.checkInDate ? formData.checkOutDate : addDays(formData.checkInDate, 1);
    const next = addDays(current, delta);
    if (next > formData.checkInDate) setFormData({ ...formData, checkOutDate: next });
  };

  const toggleRoomSelection = (room) => {
    const isSelected = formData.selectedRooms.some(r => r.roomId === room.roomId);
    if (isSelected) {
      setFormData({ ...formData, selectedRooms: formData.selectedRooms.filter(r => r.roomId !== room.roomId) });
    } else {
      setFormData({ ...formData, selectedRooms: [...formData.selectedRooms, room] });
    }
  };

  const calculateNights = () => {
    if (formData.checkInDate && formData.checkOutDate) {
      const diff = new Date(formData.checkOutDate) - new Date(formData.checkInDate);
      return Math.ceil(diff / (1000 * 60 * 60 * 24));
    }
    return 0;
  };

  const nights = calculateNights();
  // Room types among the available rooms, for the filter chips on the room step.
  const roomTypeOptions = Object.values(availableRooms.reduce((types, room) => {
    const key = String(room.roomTypeId);
    types[key] = { key, name: room.roomType?.typeName || 'Other', count: (types[key]?.count || 0) + 1 };
    return types;
  }, {})).sort((a, b) => a.name.localeCompare(b.name));
  const totalDue = formData.selectedRooms.reduce((acc, room) => acc + (rateOf(room) * nights), 0);
  const agreedRooms = formData.selectedRooms.filter(room => rateOf(room) !== parseFloat(room.roomType.basePrice));

  const changePrice = (room, value) => {
    const rate = Math.round(Number(value) * 100) / 100;
    const nextTotal = totalDue + ((Number.isFinite(rate) ? rate : 0) - rateOf(room)) * nights;
    // Keep "paid in full" in step with the new total.
    if (Number(formData.amountPaid) === Math.round(totalDue * 100) / 100) setFormData(prev => ({ ...prev, amountPaid: nextTotal.toFixed(2) }));
    setPrices(prev => ({ ...prev, [room.roomId]: value }));
  };

  // Quick Add Guest Handler
  const handleQuickAddGuest = async (e) => {
    e.preventDefault();
    const name = newGuestData.fullName.trim().replace(/\s+/g, " ");
    const phone = newGuestData.phone.trim();
    const email = newGuestData.email.trim();
    if (name.length < 2) {
      toast.error('Enter the guest\x27s full name (at least 2 letters).');
      return;
    }
    if (phone && !/^0\d{9}$/.test(phone)) {
      toast.error('Phone number must be 10 digits starting with 0, or leave it empty.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      toast.error('That email address doesn\x27t look right. Fix it or leave it empty.');
      return;
    }
    setIsSavingGuest(true);
    try {
      const res = await createGuest({ ...newGuestData, fullName: name, phone, email, idNumber: newGuestData.idNumber.trim() });
      const createdGuest = res.data.data;
      setGuests(prev => [createdGuest, ...prev]);
      // 🌟 CHANGED: Set propertyGuestId
      setFormData(prev => ({ ...prev, propertyGuestId: String(createdGuest.guestId) }));
      setPhoneLookup(toPhoneInputValue(createdGuest.phone));
      lastAutoLookupRef.current = toPhoneInputValue(createdGuest.phone);
      setPhoneLookupResult(null);
      setMatchedGuestName('');
      setIsEditingMatchedName(false);
      setPhoneLookupMessage(`Selected guest: ${createdGuest.fullName}${createdGuest.phone ? ` · ${toPhoneInputValue(createdGuest.phone)}` : ''}`);
      setShowNameGuestSearch(false);
      setIsAddGuestOpen(false);
      setNewGuestData({ fullName: '', phone: '', email: '', idNumber: '' });
      toast.success(`${createdGuest.fullName} added and selected!`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create guest.');
    } finally {
      setIsSavingGuest(false);
    }
  };

  const handlePhoneLookup = async (phone = phoneLookup) => {
    if (!phone.trim()) {
      setPhoneLookupMessage('Enter a phone number to look up, or add the guest without one.');
      return;
    }

    const requestId = ++phoneLookupRequestRef.current;
    setIsPhoneLookupLoading(true);
    setPhoneLookupResult(null);
    setMatchedGuestName('');
    setPhoneLookupMessage('');
    setFormData(prev => ({ ...prev, propertyGuestId: '' }));

    try {
      const response = await lookupGuestByPhone(phone);
      if (requestId !== phoneLookupRequestRef.current) return;
      const guest = response.data.data;
      if (!guest) {
        setPhoneLookupMessage(`No guest exists with ${phone}. Would you like to create a guest with this number?`);
        return;
      }

      setPhoneLookupResult(guest);
      setMatchedGuestName(guest.fullName);
      setIsEditingMatchedName(false);
      setGuests(prev => [guest, ...prev.filter(item => item.guestId !== guest.guestId)]);
      if (guest.isActive) {
        setFormData(prev => ({ ...prev, propertyGuestId: String(guest.guestId) }));
        setPhoneLookupMessage('');
      } else {
        setPhoneLookupMessage('This guest profile is inactive.');
      }
    } catch (err) {
      if (requestId !== phoneLookupRequestRef.current) return;
      setPhoneLookupMessage(err.response?.data?.message || 'Could not look up this phone number.');
    } finally {
      if (requestId === phoneLookupRequestRef.current) setIsPhoneLookupLoading(false);
    }
  };

  // Look up a complete phone number automatically after typing pauses.
  useEffect(() => {
    const digits = phoneLookup.replace(/\D/g, '');
    if (!isOpen || currentStep !== 2 || digits.length !== 10 || lastAutoLookupRef.current === digits) return;

    const value = phoneLookup;
    const timer = setTimeout(() => {
      lastAutoLookupRef.current = digits;
      handlePhoneLookup(value);
    }, 500);

    return () => clearTimeout(timer);
  }, [phoneLookup, isOpen, currentStep]);

  const confirmPhoneGuest = async () => {
    if (!phoneLookupResult || !matchedGuestName.trim()) {
      toast.error('Guest name is required.');
      return;
    }

    setIsResolvingPhoneGuest(true);
    try {
      let guest = phoneLookupResult;
      const correctedName = matchedGuestName.trim();
      if (guest.fullName !== correctedName || !guest.isActive) {
        const response = await updateGuest(guest.guestId, {
          fullName: correctedName,
          isActive: true,
        });
        guest = response.data.data;
      }

      setGuests(prev => [guest, ...prev.filter(item => item.guestId !== guest.guestId)]);
      setPhoneLookupResult(guest);
      setMatchedGuestName(guest.fullName);
      setIsEditingMatchedName(false);
      setFormData(prev => ({ ...prev, propertyGuestId: String(guest.guestId) }));
      setPhoneLookupMessage('Guest confirmed and selected for this reservation.');
      toast.success(guest.fullName === phoneLookupResult.fullName ? 'Guest selected.' : 'Guest profile name updated and selected.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update this guest.');
    } finally {
      setIsResolvingPhoneGuest(false);
    }
  };

  const nextStep = () => {
    if (currentStep === 1) {
      // Step 1: dates and at least one room.
      if (!formData.checkInDate || !formData.checkOutDate) {
        toast.error('Choose both the arrival and departure dates.');
        return;
      }
      if (formData.checkInDate < defaultToday()) { // the server re-checks with its own date
        toast.error('Check-in date cannot be in the past.');
        return;
      }
      if (nights <= 0) {
        toast.error('Departure date must be after arrival date.');
        return;
      }
      if (formData.selectedRooms.length === 0) {
        toast.error('Tap at least one room to continue.');
        return;
      }
    }
    if (currentStep === 2 && !formData.propertyGuestId) {
      // Step 2: the guest.
      toast.error('Choose the guest: enter their phone number, or tap "Guest has no phone number".');
      setGuestRequired(true);
      requestAnimationFrame(() => {
        guestPhoneInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        guestPhoneInputRef.current?.focus();
      });
      return;
    }
    if (currentStep === 2 && !formData.source) {
      toast.error('Choose how the guest booked: Walk-in or Phone.');
      setSourceRequired(true);
      return;
    }
    setCurrentStep(prev => prev + 1);
  };

  const prevStep = () => setCurrentStep(prev => prev - 1);

  const handleSubmit = (e) => {
    e.preventDefault();
    const exactTotal = parseFloat(totalDue.toFixed(2));
    if (formData.recordPayment) {
      const raw = String(formData.amountPaid ?? '').trim();
      const amount = Number(raw);
      // Empty is fine: the booking is saved with no payment yet.
      if (raw && (!/^\d+(\.\d{1,2})?$/.test(raw) || amount < 0)) {
        toast.error('Payment amount must be a number with up to 2 decimal places, or leave it empty.');
        return;
      }
      if (raw && amount > exactTotal) {
        toast.error(`Payment can't be more than the total due (GHS ${exactTotal.toFixed(2)}).`);
        return;
      }
      if (amount > 0 && !formData.paymentMethod) {
        toast.error('Choose how the guest paid: Cash, Mobile Money or Card.');
        return;
      }
    }
    if (!formData.source) { toast.error('Choose how the guest booked: Walk-in or Phone.'); setSourceRequired(true); setCurrentStep(2); return; }
    if (formData.selectedRooms.some(room => !(rateOf(room) > 0))) { toast.error('Enter a price above zero for every room.'); return; }
    if (agreedRooms.length && priceReason.trim().length < 5) { toast.error('Enter why this price was agreed (at least 5 characters).'); return; }
    const exactPaid = formData.recordPayment ? parseFloat(parseFloat(formData.amountPaid || 0).toFixed(2)) : 0;
    
    const payload = {
      propertyId, 
      // 🌟 CHANGED: Send propertyGuestId instead of guestId
      propertyGuestId: parseInt(formData.propertyGuestId), 
      staffId: user?.userId, 
      source: formData.source,
      checkInDate: formData.checkInDate, 
      checkOutDate: formData.checkOutDate, 
      rooms: formData.selectedRooms.map(room => ({
        roomId: room.roomId, 
        roomTypeId: room.roomTypeId, 
        agreedPricePerNight: rateOf(room),
      })),
      ...(agreedRooms.length ? { priceReason: priceReason.trim() } : {}),
      amountPaid: 0, 
      initialPayment: exactPaid, 
      paymentMethod: formData.paymentMethod, 
      gatewayReference: (takesReference(formData.paymentMethod) && formData.gatewayReference.trim()) || null,
      sendSmsConfirmation: sendSms && guestHasPhone,
    };
    onSubmit(payload);
  };

  if (!isOpen) return null;

  // ==========================================
  // 🌟 SUCCESS STATE & RECEIPT FLOW
  // ==========================================
  if (createdReservation) {
    // Arriving today (or earlier): ask if the guest is here, so walk-ins are checked in straight away.
    const arrivingRooms = (createdReservation.reservationRooms || []).filter((stay) => stay.status === 'Reserved' && String(stay.checkInDate || '').slice(0, 10) <= today);
    const openBooking = () => { const id = createdReservation.reservationId; setShowReceipt(false); onClose(); navigate(`/bookings/${id}`); };
    const checkInNow = () => {
      const id = createdReservation.reservationId;
      setShowReceipt(false);
      onClose();
      navigate(arrivingRooms.length === 1 ? `/bookings/${id}?do=checkin&stay=${arrivingRooms[0].reservationRoomId}` : `/bookings/${id}`);
    };
    return (
      <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
        <div className="bg-surface w-full max-w-md rounded-xl shadow-xl border border-border overflow-hidden">
          <div className="p-8 text-center">
            <div className="w-16 h-16 bg-success-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Check size={32} className="text-success-600" />
            </div>
            <h2 className="text-xl font-bold text-text">Booking created!</h2>
            <p className="text-text-muted mt-2">
              Booking <span className="font-bold text-text">{createdReservation.confirmationCode || `#${createdReservation.reservationId?.slice(0, 8).toUpperCase()}`}</span> has been successfully saved.
            </p>
            {smsConfirmation && (
              <p className={`mt-2 text-sm ${smsConfirmation.ok ? 'text-success-700' : 'text-warning-700'}`}>
                {smsConfirmation.ok ? `Confirmation SMS sent${smsConfirmation.recipient ? ` to 0${String(smsConfirmation.recipient).slice(-9)}` : ''}.` : smsConfirmation.message}
              </p>
            )}
            {arrivingRooms.length > 0 ? (
              <>
                <div className="mt-5 rounded-lg border border-primary-200 bg-primary-50 p-3 text-left">
                  <p className="text-sm font-semibold text-text">Is the guest here now?</p>
                  <p className="mt-0.5 text-xs text-text-muted">Check them in now so the room shows as occupied. Bookings never checked in expire automatically.</p>
                </div>
                <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
                  <button type="button" onClick={() => { setShowReceipt(false); onClose(); }} className="min-h-11 rounded-lg border border-border bg-surface px-5 text-sm font-semibold text-text hover:bg-secondary-50">Later</button>
                  <button type="button" onClick={openBooking} className="min-h-11 rounded-lg border border-border bg-surface px-5 text-sm font-semibold text-text hover:bg-secondary-50">Open booking</button>
                  <button type="button" onClick={() => setShowReceipt(true)} className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-5 text-sm font-semibold text-text hover:bg-secondary-50"><Printer size={16} /> Print receipt</button>
                  <button type="button" onClick={checkInNow} className="flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary-600 px-5 text-sm font-semibold text-text-inverted hover:bg-primary-700"><LogIn size={16} /> Check in now</button>
                </div>
              </>
            ) : (
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">
              <button
                onClick={() => { setShowReceipt(false); onClose(); }}
                className="min-h-11 px-5 text-sm font-semibold text-text bg-surface border border-border rounded-lg hover:bg-secondary-50 transition"
              >
                Close
              </button>
              <button type="button" onClick={openBooking} className="min-h-11 px-5 text-sm font-semibold text-text bg-surface border border-border rounded-lg hover:bg-secondary-50 transition">Open booking</button>
              <button
                onClick={() => setShowReceipt(true)}
                className="min-h-11 px-5 text-sm font-semibold text-text-inverted bg-primary-600 rounded-lg hover:bg-primary-700 transition flex items-center justify-center gap-2"
              >
                <Printer size={16} /> Print Receipt
              </button>
            </div>
            )}
          </div>
          {showReceipt && (
            <ThermalReceiptModal
              isOpen={showReceipt}
              onClose={() => setShowReceipt(false)}
              reservation={createdReservation}
              stats={{
                totalAmount: createdReservation.totalAmount,
                totalPaid: createdReservation.amountPaid,
                balanceDue: Math.max(0, Number(createdReservation.totalAmount || 0) - Number(createdReservation.amountPaid || 0)),
              }}
            />
          )}
        </div>
      </div>
    );
  }

  const formatCurrency = (val) => parseFloat(val || 0).toFixed(2);
  const formatDate = (dateStr) => new Date(dateStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-surface w-full max-w-4xl rounded-xl shadow-xl border border-border overflow-hidden max-h-[90vh] flex flex-col">
        <div className="p-6 border-b border-border">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-text">New booking</h2>
            <button onClick={onClose} className="p-2 rounded-lg hover:bg-secondary-100 text-text-muted transition">
              <X size={20} />
            </button>
          </div>
          <div className="flex items-center justify-center gap-2">
            <StepIndicator num={1} label="Dates & Room" active={currentStep >= 1} completed={currentStep > 1} />
            <div className={`w-12 h-0.5 ${currentStep > 1 ? 'bg-primary-500' : 'bg-border'}`} />
            <StepIndicator num={2} label="Guest" active={currentStep >= 2} completed={currentStep > 2} />
            <div className={`w-12 h-0.5 ${currentStep > 2 ? 'bg-primary-500' : 'bg-border'}`} />
            <StepIndicator num={3} label="Confirm & Pay" active={currentStep >= 3} completed={false} />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6">
          {currentStep === 1 && (
            <div className="space-y-6">
              <div className="mx-auto max-w-2xl">
                <p className="mb-3 text-sm text-text-muted">Pick the dates, then tap the rooms the guest wants.</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-text mb-1.5">Check-in Date *</label>
                    <input 
                      type="date" 
                      name="checkInDate" 
                      min={today} 
                      value={formData.checkInDate} 
                      onChange={handleChange} 
                      required 
                      className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition" 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-text mb-1.5">Departure Date *<StayNights checkIn={formData.checkInDate} checkOut={formData.checkOutDate} /></label>
                    <input 
                      type="date" 
                      name="checkOutDate" 
                      min={getMinCheckOut(formData.checkInDate)} 
                      value={formData.checkOutDate} 
                      onChange={handleChange} 
                      required 
                      className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition" 
                    />
                    <div className="mt-2 flex items-center gap-2">
                      <button type="button" onClick={() => changeNights(-1)} disabled={!formData.checkInDate || nights <= 1} aria-label="Remove one night"
                        className="min-h-10 rounded-lg border border-border px-3 text-sm font-semibold text-text hover:bg-secondary-50 disabled:opacity-40">− 1 night</button>
                      <button type="button" onClick={() => changeNights(1)} disabled={!formData.checkInDate} aria-label="Add one night"
                        className="min-h-10 rounded-lg border border-primary-300 bg-primary-50 px-3 text-sm font-semibold text-primary-700 hover:bg-primary-100 disabled:opacity-40">+ 1 night</button>
                    </div>
                  </div>
                </div>
                </div>
            <div className="space-y-5">
              <div className="bg-secondary-50 p-4 rounded-xl border border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-text">Available Rooms</h3>
                  <p className="text-xs text-text-muted">{formatDate(formData.checkInDate)} → {formatDate(formData.checkOutDate)} ({nights} Night{nights > 1 ? 's' : ''})</p>
                </div>
                <p className="text-xs font-semibold text-primary-600">Tick one or more rooms to add to this booking.</p>
              </div>
              {/* Fixed-height slot so the dialog does not jump while rooms refresh. */}
              <p className={`flex h-4 items-center gap-1.5 text-xs text-text-muted ${isFetchingRooms && availableRooms.length > 0 ? 'visible' : 'invisible'}`} aria-live="polite">
                <Loader2 className="animate-spin" size={12} /> Updating rooms for the new dates…
              </p>
              {isFetchingRooms && availableRooms.length === 0 ? (
                <div className="p-12 text-center text-text-muted flex flex-col items-center gap-2"><Loader2 className="animate-spin" size={24} /> Searching...</div>
              ) : availableRooms.length === 0 ? (
                <div className="p-12 text-center text-warning-700 bg-warning-50 rounded-xl border border-warning-100 flex flex-col items-center gap-2"><AlertCircle size={24} /> <p className="font-semibold">No rooms available.</p></div>
              ) : (
                <>
                {/* Tap a room type to show only those rooms (selected rooms stay selected). */}
                {roomTypeOptions.length > 1 && (
                  <div role="group" aria-label="Filter by room type" className="flex flex-wrap gap-2">
                    {[{ key: 'all', name: 'All types', count: availableRooms.length }, ...roomTypeOptions].map(option => (
                      <button key={option.key} type="button" aria-pressed={roomTypeFilter === option.key} onClick={() => setRoomTypeFilter(option.key)} className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-semibold transition ${roomTypeFilter === option.key ? 'border-primary-600 bg-primary-600 text-white' : 'border-border bg-surface text-text hover:bg-secondary-50'}`}>
                        {option.name}<span className={`rounded-full px-2 text-xs ${roomTypeFilter === option.key ? 'bg-white/20' : 'bg-secondary-100 text-text-muted'}`}>{option.count}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {availableRooms.filter(room => roomTypeFilter === 'all' || !roomTypeOptions.some(option => option.key === roomTypeFilter) || String(room.roomTypeId) === roomTypeFilter).map(room => {
                    const isSelected = formData.selectedRooms.some(r => r.roomId === room.roomId);
                    const price = parseFloat(room.roomType.basePrice);
                    return (
                      <button type="button" key={room.roomId} onClick={() => toggleRoomSelection(room)} className={`relative p-4 rounded-xl border text-left transition-all ${isSelected ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-500/20' : 'border-border bg-background hover:border-primary-300 hover:bg-secondary-50'}`}>
                        {isSelected && <div className="absolute top-2 right-2 w-6 h-6 bg-primary-600 rounded-full flex items-center justify-center"><Check size={14} className="text-white" /></div>}
                        <div className="flex items-center gap-2 mb-2">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${isSelected ? 'bg-primary-100 text-primary-700' : 'bg-success-50 text-success-700'}`}>{isSelected ? 'SELECTED' : 'AVAILABLE'}</span>
                          <span className="text-lg font-bold text-text">{room.roomNumber}</span>
                        </div>
                        <p className="text-xs text-text-muted mb-3">Floor {room.floor} · {room.roomType.typeName}</p>
                        <AmenityTags roomType={room.roomType} max={3} className="mb-3" />
                        <div className="border-t border-border pt-2 mt-auto">
                          {/* Price per night is what guests ask for, so it is the main figure (same as Check Availability). */}
                          <p className={`whitespace-nowrap text-xl font-bold ${isSelected ? 'text-primary-600' : 'text-text'}`}>GHS {formatCurrency(price)}<span className="text-sm font-semibold text-text-muted"> / night</span></p>
                          <p className="mt-1 text-xs text-text-muted">Total for {nights} night{nights !== 1 ? 's' : ''}: <span className="font-semibold text-text">GHS {formatCurrency(price * nights)}</span></p>
                        </div>
                      </button>
                    );
                  })}
                </div>
                </>
              )}
            </div>
            </div>
          )}

          {currentStep === 2 && (
            <div className="space-y-5 max-w-2xl mx-auto">
              <div>
                <label htmlFor="reservation-guest-phone" className="block text-sm font-semibold text-text mb-1.5">Guest's phone number <span className="font-normal text-text-muted">(10 digits)</span></label>
                <div className="flex gap-2">
                  <input
                    id="reservation-guest-phone"
                    ref={guestPhoneInputRef}
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phoneLookup}
                    onChange={(e) => {
                      setGuestRequired(false);
                      phoneLookupRequestRef.current += 1;
                      lastAutoLookupRef.current = '';
                      setIsPhoneLookupLoading(false);
                      setPhoneLookup(e.target.value.replace(/\D/g, '').slice(0, 10));
                      setPhoneLookupResult(null);
                      setMatchedGuestName('');
                      setPhoneLookupMessage('');
                      setFormData(prev => ({ ...prev, propertyGuestId: '' }));
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                    placeholder="e.g. 0241234567" autoFocus
                    aria-invalid={guestRequired}
                    aria-describedby={guestRequired ? 'reservation-guest-required' : undefined}
                    className={`w-full px-4 py-2.5 bg-background border rounded-lg text-text placeholder:text-text-muted outline-none transition focus:ring-2 ${guestRequired ? 'border-danger-500 ring-2 ring-danger-500/20 focus:border-danger-500 focus:ring-danger-500/20' : 'border-border focus:ring-primary-500/20 focus:border-primary-500'}`}
                  />
                </div>
                {guestRequired && <p id="reservation-guest-required"className="mt-2 text-sm font-medium text-danger-700">Enter the guest’s phone number or choose “Guest has no phone number”.</p>}
                {isPhoneLookupLoading && (
                  <p className="mt-2 inline-flex items-center gap-2 text-xs text-text-muted">
                    <Loader2 size={14} className="animate-spin" /> Checking for an existing guest…
                  </p>
                )}
                {phoneLookupMessage && !phoneLookupMessage.startsWith('No guest exists with') && (
                  <p className={`mt-2 text-xs ${phoneLookupResult?.isActive === false ? 'text-warning-700' : phoneLookupResult || formData.propertyGuestId ? 'text-success-700' : 'text-text-muted'}`}>
                    {phoneLookupMessage}
                  </p>
                )}
                {/* Number not registered yet: this is a new guest — register them with the number filled in. */}
                {phoneLookupMessage.startsWith('No guest exists with') && (
                  <div role="status" className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-primary-200 bg-primary-50 p-3">
                    <p className="min-w-0 flex-1 text-sm text-primary-900"><strong>New guest.</strong> <span className="select-all font-mono font-semibold">{phoneLookup}</span> isn't registered yet.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setNewGuestData({ fullName: '', phone: phoneLookup, email: '', idNumber: '' });
                        setIsAddGuestOpen(true);
                      }}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-text-inverted hover:bg-primary-700"
                    >
                      <UserPlus size={16} /> Register new guest
                    </button>
                  </div>
                )}
                {phoneLookupResult && (
                  <div className="mt-2 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-text">{phoneLookupResult.fullName}</span>
                        <span className="block text-xs text-text-muted">{phoneLookupResult.phone || 'No phone'}{phoneLookupResult.isActive === false ? ' · Inactive profile' : ''}</span>
                      </div>
                      {!isEditingMatchedName && (
                        <div className="flex shrink-0 items-center gap-2">
                          {phoneLookupResult.isActive === false && (
                            <button
                              type="button"
                              onClick={confirmPhoneGuest}
                              disabled={isResolvingPhoneGuest}
                              className="rounded-lg bg-primary-600 px-2.5 py-1.5 text-xs font-semibold text-text-inverted hover:bg-primary-700 disabled:opacity-50"
                            >
                              Reactivate
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setIsEditingMatchedName(true)}
                            className="shrink-0 px-1 py-1.5 text-xs font-semibold text-primary-700 hover:underline"
                          >
                            Edit name
                          </button>
                        </div>
                      )}
                    </div>
                    {isEditingMatchedName && (
                      <div className="flex w-full items-center gap-2">
                      <input
                        id="matched-guest-name"
                        type="text"
                        value={matchedGuestName}
                        onChange={(e) => setMatchedGuestName(e.target.value)}
                        autoFocus
                        className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-text outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20"
                      />
                      <button
                        type="button"
                        onClick={confirmPhoneGuest}
                        disabled={isResolvingPhoneGuest || !matchedGuestName.trim()}
                        className="rounded-lg bg-primary-600 px-2.5 py-2 text-xs font-semibold text-text-inverted hover:bg-primary-700 disabled:opacity-50"
                      >
                        {isResolvingPhoneGuest && <Loader2 size={14} className="animate-spin" />}
                        {phoneLookupResult.isActive === false ? 'Save & reactivate' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setMatchedGuestName(phoneLookupResult.fullName); setIsEditingMatchedName(false); }}
                        className="px-1 py-2 text-xs font-semibold text-text-muted hover:text-text"
                      >
                        Cancel
                      </button>
                      </div>
                    )}
                  </div>
                )}
                {/* Optional SMS check, offered once the guest is registered or selected. */}
                {formData.propertyGuestId && !isEditingMatchedName && <div><PhoneSmsVerify key={isOpen ? 'open' : 'closed'} phone={phoneLookup} /></div>}
                {/* Guests are found by phone (unique). No phone: go straight to the registration form. */}
                <button
                  type="button"
                  onClick={() => { setNewGuestData({ fullName: '', phone: '', email: '', idNumber: '' }); setIsAddGuestOpen(true); }}
                  className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-text hover:bg-secondary-50"
                >
                  <UserPlus size={16} /> Guest has no phone number
                </button>
              </div>
              <div>
                <fieldset>
                  <legend className="block text-sm font-semibold text-text mb-1.5">How did the guest book? *</legend>
                  <div role="radiogroup" aria-label="Booking source" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {[['Walk-in', 'Walk-in', 'Guest booked in person'], ['Phone', 'Phone', 'Guest booked by calling']].map(([value, title, hint]) => {
                      const selected = formData.source === value;
                      return (
                        <button key={value} type="button" role="radio" aria-checked={selected} onClick={() => { setFormData(current => ({ ...current, source: value })); setSourceRequired(false); }}
                          className={`min-h-14 rounded-lg border px-3 py-2 text-left text-sm transition ${selected ? 'border-primary-600 bg-primary-50 font-semibold text-primary-900' : `${sourceRequired ? 'border-danger-300' : 'border-border'} bg-surface text-text hover:bg-secondary-50`}`}>
                          <span className="block font-semibold">{title}</span>
                          <span className="block text-xs text-text-muted">{hint}</span>
                        </button>
                      );
                    })}
                  </div>
                  {sourceRequired && !formData.source && <p className="mt-1.5 text-xs font-semibold text-danger-600">Choose Walk-in or Phone.</p>}
                </fieldset>
              </div>
            </div>
          )}

          {currentStep === 3 && (
            <div className="space-y-6 max-w-3xl mx-auto">
              <div className="bg-secondary-50 p-5 rounded-xl border border-border">
                <h3 className="text-sm font-bold text-text mb-3">Booking Info</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-text-muted">Guest</p>
                    {/* 🌟 CHANGED: Find by propertyGuestId */}
                    <p className="font-semibold text-text">{guests.find(g => g.guestId == formData.propertyGuestId)?.fullName}</p>
                  </div>
                  <div>
                    <p className="text-xs text-text-muted">Handled By</p>
                    <p className="font-semibold text-text">{user?.fullName}</p>
                  </div>
                  <div>
                    <p className="text-xs text-text-muted">Check-in</p>
                    <p className="font-semibold text-text">{formatDate(formData.checkInDate)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-text-muted">Departure date</p>
                    <p className="font-semibold text-text">{formatDate(formData.checkOutDate)}</p>
                  </div>
                </div>
              </div>
              <div className="bg-surface border border-border rounded-xl overflow-hidden">
                <div className="p-4 border-b border-border bg-secondary-50/50">
                  <h3 className="text-sm font-bold text-text">Rooms ({formData.selectedRooms.length})</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-secondary-50/30 text-xs text-text-muted uppercase">
                      <tr>
                        <th className="px-4 py-2">Room</th>
                        <th className="px-4 py-2">Type</th>
                        <th className="px-4 py-2 text-right">Rate</th>
                        <th className="px-4 py-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {formData.selectedRooms.map(room => (
                        <tr key={room.roomId} className="border-t border-border">
                          <td className="px-4 py-3 font-bold text-text">Room {room.roomNumber}</td>
                          <td className="px-4 py-3 text-text-muted">{room.roomType.typeName}</td>
                          <td className="px-4 py-3 text-right text-text"><input type="number" min="0.01" step="0.01" inputMode="decimal" aria-label={`Price per night, Room ${room.roomNumber}`} value={prices[room.roomId] ?? formatCurrency(room.roomType.basePrice)} onChange={(e) => changePrice(room, e.target.value)} className="min-h-11 w-28 rounded-lg border border-border bg-background px-2 text-right text-base text-text sm:text-sm" />{rateOf(room) !== parseFloat(room.roomType.basePrice) && <span className="mt-1 block text-xs text-text-muted">Hotel price {formatCurrency(room.roomType.basePrice)}</span>}</td>
                          <td className="px-4 py-3 text-right font-bold text-text">{formatCurrency(rateOf(room) * nights)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-secondary-50/50 border-t border-border">
                        <td colSpan="3" className="px-4 py-3 text-right text-sm font-bold text-text">Total Due</td>
                        <td className="px-4 py-3 text-right text-lg font-bold text-primary-600">GHS {formatCurrency(totalDue)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
              {agreedRooms.length > 0 && (
                <label className="block text-sm font-semibold text-text">Why was this price agreed? *
                  <input type="text" value={priceReason} maxLength={300} onChange={(e) => setPriceReason(e.target.value)} placeholder="For example: regular guest, long stay" className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base font-normal text-text sm:text-sm" />
                  <span className="mt-1 block text-xs font-normal text-text-muted">The hotel price and your reason are kept for the manager.</span>
                </label>
              )}
              <div className="bg-surface border border-border rounded-xl p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <input type="checkbox" id="recordPayment" checked={formData.recordPayment} onChange={(e) => setFormData({ ...formData, recordPayment: e.target.checked, amountPaid: e.target.checked ? totalDue.toFixed(2) : '0' })} className="w-4 h-4 rounded border-border text-primary-600 focus:ring-primary-500" />
                  <label htmlFor="recordPayment" className="text-sm font-bold text-text cursor-pointer flex items-center gap-2">
                    <CreditCard size={16} /> Record Initial Payment now
                  </label>
                </div>
                {formData.recordPayment && (
                  <div className="space-y-3 pt-2 border-t border-border">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-text-muted mb-1">Initial Payment Amount (GHS) <span className="font-normal">(optional)</span></label>
                        <div className="flex gap-2">
                          <input 
                            type="number" 
                            step="0.01" 
                            min="0.01"
                            max={totalDue.toFixed(2)}
                            inputMode="decimal"
                            onKeyDown={(e) => { if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault(); }}
                            name="amountPaid" 
                            value={formData.amountPaid} 
                            onChange={handleChange}
                            placeholder={`e.g. ${totalDue.toFixed(2)}`}
                            className="flex-1 px-3 py-2 bg-background border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20" 
                          />
                          <button 
                            type="button"
                            onClick={() => setFormData({...formData, amountPaid: totalDue.toFixed(2)})}
                            className="px-3 py-2 bg-success-50 text-success-700 border border-success-200 rounded-lg text-xs font-bold hover:bg-success-100 transition whitespace-nowrap flex items-center gap-1"
                            title="Set to full amount"
                          >
                            <Check size={12} /> Full Pay
                          </button>
                        </div>
                      </div>
                      <PaymentMethodPicker compact label="Payment method" value={formData.paymentMethod} onChange={(paymentMethod) => setFormData((current) => ({ ...current, paymentMethod }))} />
                      {takesReference(formData.paymentMethod) && (
                        <div>
                          <label htmlFor="booking-payment-reference" className="block text-xs font-semibold text-text-muted mb-1">Reference (optional)</label>
                          <input id="booking-payment-reference" type="text" name="gatewayReference" maxLength={60} value={formData.gatewayReference} onChange={handleChange} placeholder={referenceHint(formData.paymentMethod)} className="w-full px-3 py-2 bg-background border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20" />
                        </div>
                      )}
                    </div>
                    <div className="flex justify-between items-center p-3 bg-secondary-50 rounded-lg border border-border">
                      <span className="text-sm font-semibold text-text">Remaining Balance to Collect:</span>
                      {(() => {
                        const paid = parseFloat(formData.amountPaid || 0);
                        const remaining = totalDue - paid;
                        const isOverdue = remaining > 0.01; 
                        return (
                          <span className={`text-lg font-bold ${isOverdue ? 'text-danger-600' : 'text-success-600'}`}>
                            GHS {formatCurrency(Math.max(0, remaining))}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
              {guestHasPhone && (
                <label className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4 text-sm font-semibold text-text cursor-pointer">
                  <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} className="w-4 h-4 rounded border-border text-primary-600 focus:ring-primary-500" />
                  <span>Send booking confirmation by SMS <span className="block text-xs font-normal text-text-muted">Texts the booking code, dates and amount paid to {phoneLookup}.</span></span>
                </label>
              )}
            </div>
          )}
        </form>

        <div className="p-6 border-t border-border bg-secondary-50/50 flex justify-between">
          <button type="button" onClick={currentStep === 1 ? onClose : prevStep} className="px-5 py-2.5 text-sm font-semibold text-text bg-surface border border-border rounded-lg hover:bg-secondary-100 transition flex items-center gap-2">
            {currentStep === 1 ? <><X size={16} /> Cancel</> : <><ChevronLeft size={16} /> Back</>}
          </button>
          {currentStep < 3 ? (
            <button type="button" onClick={nextStep} className="px-5 py-2.5 text-sm font-semibold text-text-inverted bg-primary-600 rounded-lg hover:bg-primary-700 transition flex items-center gap-2">
              Next <ChevronRight size={16} />
            </button>
          ) : (
            <button type="submit" onClick={handleSubmit} disabled={isLoading} className="px-5 py-2.5 text-sm font-semibold text-text-inverted bg-success-600 rounded-lg hover:bg-success-700 transition disabled:opacity-50 flex items-center gap-2">
              {isLoading && <Loader2 className="animate-spin" size={16} />} <Check size={16} /> Save booking
            </button>
          )}
        </div>
      </div>

      {/* Nested Quick Add Guest Modal */}
      {isAddGuestOpen && (
        <div className="mobile-dialog-overlay fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-surface w-full max-w-md rounded-xl shadow-2xl border border-border overflow-hidden">
            <div className="p-5 border-b border-border flex justify-between items-center bg-primary-50/30">
              <h3 className="text-lg font-bold text-text flex items-center gap-2">
                <UserPlus size={20} className="text-primary-600" /> Register new guest
              </h3>
              <button type="button" onClick={() => setIsAddGuestOpen(false)} className="p-1.5 rounded-lg hover:bg-secondary-100 text-text-muted transition">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleQuickAddGuest} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-text-muted mb-1">Full Name <span className="text-danger-600">*</span></label>
                <input type="text" value={newGuestData.fullName} onChange={(e) => setNewGuestData({...newGuestData, fullName: e.target.value.replace(/[^\p{L} .'-]/gu, "")})} maxLength={80} required placeholder="e.g. Kwame Asante"
                  className="w-full px-3 py-2 bg-background border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1">Phone Number <span className="font-normal">(optional, 10 digits)</span></label>
                  <input type="tel" inputMode="numeric" maxLength={10} value={newGuestData.phone} onChange={(e) => setNewGuestData({...newGuestData, phone: e.target.value.replace(/\D/g, '').slice(0, 10)})} placeholder="0244123456"
                    className="w-full px-3 py-2 bg-background border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-muted mb-1">ID Number <span className="font-normal">(optional)</span></label>
                  <input type="text" value={newGuestData.idNumber} maxLength={30} onChange={(e) => setNewGuestData({...newGuestData, idNumber: e.target.value.replace(/[^A-Za-z0-9-]/g, "").toUpperCase()})} placeholder="GHA-001"
                    className="w-full px-3 py-2 bg-background border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20" />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-3 border-t border-border">
                <button type="button" onClick={() => setIsAddGuestOpen(false)} className="px-4 py-2 text-sm font-semibold text-text bg-surface border border-border rounded-lg hover:bg-secondary-50">Cancel</button>
                <button type="submit" disabled={isSavingGuest} className="px-4 py-2 text-sm font-semibold text-text-inverted bg-primary-600 rounded-lg hover:bg-primary-700 disabled:opacity-50 flex items-center gap-2">
                  {isSavingGuest && <Loader2 className="animate-spin" size={14} />} Save & Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function StepIndicator({ num, label, active, completed }) {
  return (
    <div className="flex items-center gap-2">
      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${completed ? 'bg-primary-600 text-white' : active ? 'bg-primary-100 text-primary-700 ring-2 ring-primary-500/20' : 'bg-secondary-100 text-text-muted'}`}>
        {completed ? <Check size={14} /> : num}
      </div>
      <span className={`text-xs font-semibold hidden sm:block ${active ? 'text-text' : 'text-text-muted'}`}>{label}</span>
    </div>
  );
}

function SearchableGuestSelect({ guests, value, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const wrapperRef = useRef(null);

  const filteredGuests = guests.filter(g =>
    g.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (g.phone && g.phone.includes(searchTerm))
  );

  const selectedGuest = guests.find(g => String(g.guestId) === String(value));

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (guestId) => {
    onChange(String(guestId));
    setIsOpen(false);
    setSearchTerm('');
  };

  return (
    <div ref={wrapperRef} className="relative flex-1">
      <input
        type="text"
        value={isOpen ? searchTerm : (selectedGuest ? `${selectedGuest.fullName} (${selectedGuest.phone || 'No phone provided'})` : '')}
        onChange={(e) => {
          setSearchTerm(e.target.value);
          if (!isOpen) setIsOpen(true);
          if (!e.target.value) onChange('');
        }}
        onFocus={() => setIsOpen(true)}
        placeholder="Search by name or phone..."
        className="w-full px-4 py-2.5 bg-background border border-border rounded-lg text-text placeholder:text-text-muted focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 outline-none transition"
      />
      {isOpen && (
        <div className="absolute z-20 w-full mt-1 bg-surface border border-border rounded-lg shadow-xl max-h-60 overflow-y-auto">
          {filteredGuests.length > 0 ? (
            filteredGuests.map(g => (
              <button
                key={g.guestId}
                type="button"
                onClick={() => handleSelect(g.guestId)}
                className={`w-full text-left px-4 py-2.5 text-sm transition flex justify-between items-center ${String(g.guestId) === String(value) ? 'bg-primary-50 text-primary-700 font-semibold' : 'text-text hover:bg-secondary-50'}`}
              >
                <span>{g.fullName}</span>
                <span className="text-xs text-text-muted">{g.phone || 'No phone provided'}</span>
              </button>
            ))
          ) : (
            <div className="px-4 py-3 text-sm text-text-muted text-center">
              No guests found. <br/>
              <button type="button" onClick={() => setIsOpen(false)} className="text-primary-600 font-semibold hover:underline mt-1">
                Click "Add Guest" to create one.
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
