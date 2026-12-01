import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, Link } from 'react-router-dom';
import { registerHotel } from '../api/auth';
import BackButton from '../components/ui/BackButton';
import './landing.css';
import { useAuthStore } from '../store/authStore';
import toast from 'react-hot-toast';
import { Building2, User, ArrowRight, ArrowLeft, Loader2, CheckCircle2, Sparkles, MapPin, Eye, EyeOff } from 'lucide-react';
import { isWithinGhanaBounds, googleMapsUrl, GHANA_REGIONS } from '../utils/ghanaCoordinates';


export default function HotelRegistrationWizard() {
  const navigate = useNavigate();
  const login = useAuthStore((state) => state.login);
  
  const [step, setStep] = useState(1);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    // Step 1: Hotel Details
    hotelName: '',
    slug: '',
    email: '',
    phone: '',
    area: '',
    city: '',
    region: '',
    latitude: '',
    longitude: '',
    // Step 2: Owner Details
    ownerName: '',
    ownerEmail: '',
    password: '',
  });

  const mutation = useMutation({
    mutationFn: registerHotel,
    onSuccess: (response) => {
      const { user, accessToken, refreshToken, permissions } = response.data.data;
      
      // 🌟 AUTO-LOGIN: Save the new owner's data to Zustand
      login(user, { accessToken, refreshToken }, user.permissions); 
      
      toast.success('Welcome aboard! Your hotel is ready.');
      
      // Redirect to the dashboard
      navigate('/dashboard');
    },
    onError: (error) => {
      toast.error(error.response?.data?.message || 'Failed to register hotel.');
    },
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const updated = { ...prev, [name]: value };
      // Auto-generate slug from hotel name (URL friendly)
      if (name === 'hotelName') {
        updated.slug = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      }
      return updated;
    });
  };

  const nextStep = (e) => {
    e.preventDefault();
    const noCoordinates = !String(formData.latitude).trim() && !String(formData.longitude).trim();
    if (!noCoordinates && (!isWithinGhanaBounds(Number(formData.latitude), Number(formData.longitude)) || !formData.latitude || !formData.longitude)) {
      toast.error('Enter both coordinates within Ghana, or leave both empty and add them later.');
      return;
    }
    setStep(2);
  };

  const prevStep = () => setStep(1);

  const captureLocation = () => {
    if (!navigator.geolocation) return toast.error('Location is unavailable in this browser. Enter coordinates from Google Maps.');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (!isWithinGhanaBounds(coords.latitude, coords.longitude)) return toast.error('This location is outside Ghana. Enter the hotel’s coordinates from Google Maps.');
      setFormData((current) => ({ ...current, latitude: String(coords.latitude), longitude: String(coords.longitude) }));
      toast.success('Location captured. Check the map pin before continuing.');
    }, () => toast.error('Location access was unavailable. Enter coordinates from Google Maps.'), { enableHighAccuracy: true, timeout: 12000 });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (formData.password !== confirmPassword) {
      toast.error('Passwords do not match. Type the same password in both fields.');
      return;
    }
    mutation.mutate(formData);
  };

  return (
    <div className="lp min-h-screen flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-2xl">
        <BackButton mobileOnly fallback="/for-hotels" label={step > 1 ? 'Back to hotel details' : 'Back'} onBack={step > 1 ? prevStep : undefined} confirmWhen={step === 1 && Object.values(formData).some(Boolean)} disabled={mutation.isPending} className="mb-5" />
        <div className="lp-fade text-center mb-8">
          <p className="lp-mono text-xs font-semibold uppercase tracking-[0.2em] text-[var(--leaf)]">For hotels &amp; guest houses</p>
          <h1 className="lp-serif mt-3 text-4xl font-semibold text-[var(--ink)] sm:text-5xl">
            Register your hotel
          </h1>
          <p className="text-[var(--ink-soft)] mt-2">Get your own hotel management system and public booking page in minutes.</p>
        </div>

        {/* Progress Bar */}
        <div className="flex items-center justify-center mb-8 gap-4">
          <StepIndicator step={1} currentStep={step} icon={Building2} label="Hotel Details" />
          <div className={`h-1 w-12 rounded-full transition-colors ${step > 1 ? 'bg-[var(--ink)]' : 'bg-[#0c2a21]/15'}`} />
          <StepIndicator step={2} currentStep={step} icon={User} label="Owner Account" />
        </div>

        {/* Form Card */}
        <div className="lp-fade bg-white border border-[#0c2a21]/15 rounded-3xl shadow-[0_30px_60px_-30px_rgba(12,42,33,0.35)] p-5 sm:p-9" style={{ animationDelay: '120ms' }}>
          <form onSubmit={step === 1 ? nextStep : handleSubmit}>
            
            {/* ========================================== */}
            {/* STEP 1: HOTEL DETAILS                      */}
            {/* ========================================== */}
            {step === 1 && (
              <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                <div>
                  <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Hotel Name *</label>
                  <input 
                    type="text" name="hotelName" value={formData.hotelName} onChange={handleChange} required
                    placeholder="e.g. Sunset Beach Resort"
                    className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15 focus:border-[var(--leaf)] transition" 
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Your Unique URL Slug *</label>
                  <div className="flex items-center border border-[#0c2a21]/15 rounded-2xl overflow-hidden bg-[#fffdf8] focus-within:ring-4 focus-within:ring-[#047857]/15 focus-within:border-[var(--leaf)]">
                    <span className="px-3 py-3 bg-[var(--paper)] text-[var(--ink-soft)] text-sm border-r border-[#0c2a21]/15">myapp.com/hotels/</span>
                    <input 
                      type="text" name="slug" value={formData.slug} onChange={handleChange} required
                      placeholder="sunset-beach-resort"
                      className="flex-1 px-3 py-3 bg-transparent text-[var(--ink)] outline-none text-sm" 
                    />
                  </div>
                  <p className="text-xs text-[var(--ink-soft)] mt-1.5">This will be the public link guests use to book rooms.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Hotel Email *</label>
                    <input type="email" name="email" value={formData.email} onChange={handleChange} required
                      className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15" 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Phone Number *</label>
                    <input type="tel" name="phone" value={formData.phone} onChange={handleChange} required
                      className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15" 
                    />
                  </div>
                </div>

                <div className="border-t border-[#0c2a21]/15 pt-5 space-y-4">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2"><MapPin size={16} className="text-[var(--leaf)]" /> Hotel location</h2>
                    <p className="text-xs text-[var(--ink-soft)] mt-1">Use your current location only while at the hotel. Otherwise, find the hotel on Google Maps, right-click its exact location, and copy the latitude and longitude.</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Region *</label>
                      <select name="region" value={formData.region} onChange={handleChange} required className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15 focus:border-[var(--leaf)]">
                        <option value="">Select region</option>
                        {GHANA_REGIONS.map((region) => <option key={region} value={region}>{region}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">City / Town *</label>
                      <input type="text" name="city" value={formData.city} onChange={handleChange} required placeholder="e.g. Accra" className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15 focus:border-[var(--leaf)]" />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Area / Neighbourhood *</label>
                      <input type="text" name="area" value={formData.area} onChange={handleChange} required placeholder="e.g. Osu" className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15 focus:border-[var(--leaf)]" />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button type="button" onClick={captureLocation} className="rounded-full border border-[var(--leaf)] px-4 py-2 text-sm font-semibold text-[var(--leaf)] hover:bg-[var(--paper)]">Use my location at the hotel</button>
                    <a href="https://www.google.com/maps" target="_blank" rel="noopener noreferrer" className="rounded-full border border-[#0c2a21]/15 px-4 py-2 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--paper)]">Find hotel on Google Maps ↗</a>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><label htmlFor="hotel-latitude" className="block text-sm font-semibold text mb-1.5">Latitude <span className="font-normal text-[var(--ink-soft)]">(optional)</span></label><input id="hotel-latitude" type="number" step="any" name="latitude" value={formData.latitude} onChange={handleChange} placeholder="e.g. 5.6037" className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl" /></div>
                    <div><label htmlFor="hotel-longitude" className="block text-sm font-semibold text mb-1.5">Longitude <span className="font-normal text-[var(--ink-soft)]">(optional)</span></label><input id="hotel-longitude" type="number" step="any" name="longitude" value={formData.longitude} onChange={handleChange} placeholder="e.g. -0.1870" className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl" /></div>
                  </div>
                  {formData.latitude && formData.longitude && isWithinGhanaBounds(Number(formData.latitude), Number(formData.longitude)) && <a href={googleMapsUrl(formData.latitude, formData.longitude)} target="_blank" rel="noopener noreferrer" className="inline-block text-sm font-semibold text-[var(--leaf)] underline">Check this hotel pin on Google Maps ↗</a>}
                </div>

                <button type="submit" className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-[var(--ink)] text-white font-semibold rounded-full hover:bg-[var(--leaf)] transition shadow-md mt-6">
                  Next: Create Owner Account <ArrowRight size={18} />
                </button>
              </div>
            )}

            {/* ========================================== */}
            {/* STEP 2: OWNER ACCOUNT                      */}
            {/* ========================================== */}
            {step === 2 && (
              <div className="space-y-5 animate-in fade-in slide-in-from-right-4 duration-300">
                <div className="p-4 bg-[#e6f4ee] border border-[var(--leaf)] rounded-lg text-sm text-[var(--leaf)] flex gap-2">
                  <CheckCircle2 size={18} className="flex-shrink-0 mt-0.5" />
                  <span>Almost there! Now create your personal manager account to access the dashboard.</span>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Your Full Name *</label>
                  <input type="text" name="ownerName" value={formData.ownerName} onChange={handleChange} required
                    className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15" 
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Your Email (Username) *</label>
                  <input type="email" name="ownerEmail" value={formData.ownerEmail} onChange={handleChange} required
                    className="w-full px-4 py-3 bg-[#fffdf8] border border-[#0c2a21]/15 rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15" 
                  />
                </div>

                <div>
                  <label htmlFor="owner-password" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Create Password *</label>
                  <div className="flex items-center rounded-2xl border border-[#0c2a21]/15 bg-[#fffdf8] focus-within:ring-4 focus-within:ring-[#047857]/15">
                    <input id="owner-password" type={showPassword ? 'text' : 'password'} name="password" value={formData.password} onChange={handleChange} required minLength={6} autoComplete="new-password"
                      className="min-w-0 flex-1 bg-transparent px-4 py-3 text-[var(--ink)] outline-none" />
                    <button type="button" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}
                      className="flex min-h-11 min-w-11 items-center justify-center gap-1 px-3 text-sm font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)]">
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />} <span className="hidden sm:inline">{showPassword ? 'Hide' : 'Show'}</span>
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-[var(--ink-soft)]">At least 6 characters.</p>
                </div>

                <div>
                  <label htmlFor="owner-password-confirm" className="block text-sm font-semibold text-[var(--ink)] mb-1.5">Confirm Password *</label>
                  <input id="owner-password-confirm" type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password"
                    aria-invalid={Boolean(confirmPassword) && confirmPassword !== formData.password}
                    className={`w-full px-4 py-3 bg-[#fffdf8] border rounded-2xl text-[var(--ink)] outline-none focus:ring-4 focus:ring-[#047857]/15 ${confirmPassword && confirmPassword !== formData.password ? 'border-danger-500' : 'border-[#0c2a21]/15'}`} />
                  {confirmPassword && (confirmPassword === formData.password
                    ? <p className="mt-1 text-xs font-semibold text-success-700">Passwords match.</p>
                    : <p role="alert" className="mt-1 text-xs font-semibold text-danger-700">Passwords do not match.</p>)}
                </div>

                <div className="flex gap-3 mt-6">
                  <button type="button" onClick={prevStep} className="flex items-center justify-center gap-2 px-6 py-3 bg-white border border-[#0c2a21]/15 text-[var(--ink)] font-semibold rounded-full hover:bg-[var(--paper)] transition">
                    <ArrowLeft size={18} /> Back
                  </button>
                  <button type="submit" disabled={mutation.isPending} className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-[var(--ink)] text-white font-semibold rounded-full hover:bg-[var(--leaf)] transition shadow-md disabled:opacity-50">
                    {mutation.isPending ? <><Loader2 className="animate-spin" size={18} /> Creating Hotel...</> : <>Create My Hotel <Sparkles size={18} /></>}
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>

        <p className="text-center text-[var(--ink-soft)] text-sm mt-8">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[var(--leaf)] hover:text-[var(--ink)]">
            Sign in here
          </Link>
        </p>
      </div>
    </div>
  );
}

// Helper Component for the Progress Bar
function StepIndicator({ step, currentStep, icon: Icon, label }) {
  const isActive = step === currentStep;
  const isComplete = step < currentStep;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className={`w-10 h-10 rounded-full flex items-center justify-center border-2 transition-all ${
        isComplete ? 'bg-[var(--ink)] border-[var(--leaf)] text-white' : 
        isActive ? 'bg-[#fffdf8] border-[var(--leaf)] text-[var(--leaf)]' : 
        'bg-[#fffdf8] border-[#0c2a21]/15 text-[var(--ink-soft)]'
      }`}>
        {isComplete ? <CheckCircle2 size={20} /> : <Icon size={18} />}
      </div>
      <span className={`text-xs font-semibold ${isActive ? 'text-[var(--ink)]' : 'text-[var(--ink-soft)]'}`}>{label}</span>
    </div>
  );
}
