import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeftIcon,
  CheckBadgeIcon,
  ExclamationTriangleIcon,
  PlusIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { useAuth } from '../context/AuthContext';
import {
  createVenue,
  getVenueById,
  updateVenue,
  uploadVenueImages,
  uploadVenueVideo,
} from '../firebase/venueService';
import { searchFoursquarePlaces } from '../firebase/foursquareService';
import VenueCardPreview from '../components/VenueCardPreview';
import FeatureLocked from '../components/FeatureLocked';
import {
  BrandInput,
  BrandLabel,
  BrandSelect,
  BrandSpinner,
  BrandTextarea,
  PageShell,
  PANEL,
  RING_SETS,
  SegmentedRule,
  WELL,
  brandButton,
} from '../components/ui/Brand';
import { useError } from '../context/ErrorContext';
import {
  hasTierAccess,
  higherTier,
  TIER_LABELS,
  useSubscription,
} from '../hooks/useSubscription';
import { cardBorderSwatchStyle, selectableCardBorders } from '../data/cardBorders';
import { useBorderCatalog } from '../context/BorderCatalogContext';
import { SUPPORT_EMAIL } from '../data/platform';

const stepTitleClass =
  'font-display text-2xl font-bold tracking-tight text-white sm:text-3xl';

const EMPTY_HOURS = {
  monday: { open: '', close: '', closed: false },
  tuesday: { open: '', close: '', closed: false },
  wednesday: { open: '', close: '', closed: false },
  thursday: { open: '', close: '', closed: false },
  friday: { open: '', close: '', closed: false },
  saturday: { open: '', close: '', closed: false },
  sunday: { open: '', close: '', closed: false },
};

// The app shows a day without both times as unknown.
const dayIsSet = (day) => Boolean(day.closed || (day.open && day.close));

const supportMailto = (subject) =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;

const EMPTY_VENUE = {
  placeId: '', // Foursquare fsq_place_id — set once the listing is matched
  // Captured from the same Foursquare result as placeId. null (not 0) when
  // unknown — the consumer app tests `typeof === 'number'`, so a 0 would read
  // as the Gulf of Guinea rather than as "no pin".
  latitude: null,
  longitude: null,
  title: '',
  address: '',
  phone: '',
  website: '',
  categories: [], // Up to MAX_CATEGORIES; first one is the primary
  description: '',
  cardBorderStyle: 'default',
  socialLinks: {
    instagram: '',
    facebook: '',
    tiktok: '',
  },
  hours: EMPTY_HOURS,
  // Consumer-app discovery filters. All optional — the app is lenient toward
  // missing values (a venue with no value is kept, not excluded), so a blank
  // field costs the owner reach rather than visibility. Vocabularies must
  // match the app's exactly; see the option lists further down.
  dressCode: '',
  coverCharge: '',
  musicGenres: [],
  dietaryOptions: [],
  // No editor while the app does not show offers; saved values pass through.
  offers: [],
};

// Maps a persisted venue doc back onto the wizard's form shape. The
// consumer app stores the primary category singular (`category`) and the
// full set (`categories`); read whichever is populated.
const venueToForm = (v) => ({
  placeId: v.placeId || '',
  latitude: typeof v.latitude === 'number' ? v.latitude : null,
  longitude: typeof v.longitude === 'number' ? v.longitude : null,
  title: v.name || v.title || '',
  address: v.address || '',
  phone: v.phone || '',
  website: v.website || '',
  categories:
    v.categories && v.categories.length > 0
      ? v.categories
      : v.category
        ? [v.category]
        : [],
  description: v.description || '',
  cardBorderStyle: v.cardBorderStyle || 'default',
  socialLinks: {
    instagram: '',
    facebook: '',
    tiktok: '',
    ...(v.socialLinks || {}),
  },
  hours: { ...EMPTY_HOURS, ...v.hours },
  dressCode: v.dressCode || '',
  // Kept as a string in form state so the input can be genuinely empty;
  // 0 is a meaningful value here (free entry), not a blank.
  coverCharge: typeof v.coverCharge === 'number' ? String(v.coverCharge) : '',
  musicGenres: v.musicGenres || [],
  dietaryOptions: v.dietaryOptions || [],
  offers: v.offers || [],
});

function CreateVenue() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const { showError, showSuccess } = useError();
  // Editing an existing card (or resuming a draft) when the route carries
  // an :id. `venueId` is the doc we read from and write back to; it also
  // gets set mid-create the first time a draft is saved, so every later
  // save updates that same doc instead of spawning duplicates.
  const params = useParams();
  const [venueId, setVenueId] = useState(params.id || null);
  const isEdit = Boolean(venueId);

  // The saved card being edited; null while creating a new one.
  const [savedVenue, setSavedVenue] = useState(null);
  const isLive = savedVenue?.published === true;
  // After approval only support can change which place this card is.
  const identityLocked = savedVenue?.verified === true;

  // The owner's plan, or this venue's own tier when that is higher.
  const { ownerTier } = useOutletContext() || {};
  const { tier, customBorders, videoUploads } = useSubscription(
    higherTier(ownerTier, savedVenue?.subscriptionTier)
  );

  const [currentStep, setCurrentStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [loadingVenue, setLoadingVenue] = useState(Boolean(params.id));
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  // The card's images, in display order. Existing images carry a Cloudinary
  // `url` only; newly-picked ones also carry the `file` awaiting upload. A
  // save uploads just the files, keeps the urls, and preserves order.
  const [images, setImages] = useState([]);

  // Same shape as one image slot: an existing clip is `{ url }`, a freshly
  // picked one is `{ url, file }` where the url is a local object URL used
  // only for the inline player until a save uploads the file.
  const [video, setVideo] = useState(null);

  const [venueData, setVenueData] = useState(EMPTY_VENUE);

  // Prefill from the existing doc when editing / resuming a draft. This is
  // what makes "Save Draft → come back later" actually restore the card
  // (previously the edit route rendered a blank wizard).
  useEffect(() => {
    if (!params.id) return;
    let alive = true;
    (async () => {
      try {
        const venue = await getVenueById(params.id);
        if (!alive) return;
        if (venue) {
          setSavedVenue(venue);
          setVenueData(venueToForm(venue));
          setImages((venue.images || []).map((url) => ({ url })));
          setVideo(venue.video ? { url: venue.video } : null);
        } else {
          showError('That card no longer exists — starting a new one.');
          setVenueId(null);
        }
      } catch (error) {
        // No form after a failed read: saving a blank one would erase the card.
        if (alive) setLoadFailed(true);
      } finally {
        if (alive) setLoadingVenue(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [params.id, showError, loadAttempt]);

  const retryLoad = () => {
    setLoadFailed(false);
    setLoadingVenue(true);
    setLoadAttempt((n) => n + 1);
  };

  const updateVenueData = (field, value) => {
    setVenueData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Uploads any newly-picked files and returns the final ordered url list,
  // interleaving freshly-uploaded urls back into their original slots.
  const resolveImageUrls = useCallback(
    async (targetId) => {
      const newFiles = images.filter((i) => i.file).map((i) => i.file);
      const uploaded = newFiles.length
        ? await uploadVenueImages(newFiles, targetId)
        : [];
      let next = 0;
      return images.map((i) => (i.file ? uploaded[next++] : i.url));
    },
    [images]
  );

  // The single save path for both "Save Draft" and "Launch Venue". A draft
  // is just an unpublished venue, so both write the same doc — `strict`
  // only decides how much we validate first and where we go afterwards.
  const persistVenue = async ({ strict }) => {
    const coverCharge =
      venueData.coverCharge === '' ? null : Number(venueData.coverCharge);
    if (coverCharge !== null && !(coverCharge >= 0)) {
      showError('Cover charge must be 0 or more.');
      return;
    }
    if (strict) {
      // An owner can't fix the listing of an approved venue, so don't ask.
      if (!identityLocked && !venueData.placeId) {
        showError('Match your venue on Foursquare in Step 1 first.');
        setCurrentStep(1);
        return;
      }
      if (
        !identityLocked &&
        (typeof venueData.latitude !== 'number' ||
          typeof venueData.longitude !== 'number')
      ) {
        showError(
          'This Foursquare listing has no map location, so guests would not see your card. Pick another listing or email support.'
        );
        setCurrentStep(1);
        return;
      }
      if (
        !venueData.title ||
        !venueData.address ||
        venueData.categories.length === 0 ||
        !venueData.phone
      ) {
        showError(
          'Please fill in Title, Address, Phone, and at least one Category.'
        );
        return;
      }
      if (images.length === 0) {
        showError('Please upload at least one image.');
        return;
      }
      if (!Object.values(venueData.hours).every(dayIsSet)) {
        showError(
          'Add an opening and closing time for each day, or tick Closed.'
        );
        setCurrentStep(4);
        return;
      }
    } else if (!venueData.title.trim()) {
      showError('Add a venue name before saving a draft.');
      return;
    }

    setSaving(true);
    try {
      const corePayload = {
        ...(identityLocked
          ? {}
          : { placeId: venueData.placeId, name: venueData.title }),
        // First selection doubles as the primary category (the consumer
        // app still reads the singular field).
        category: venueData.categories[0] || '',
        categories: venueData.categories,
        address: venueData.address,
        phone: venueData.phone,
        website: venueData.website,
        description: venueData.description,
        cardBorderStyle: venueData.cardBorderStyle,
        socialLinks: venueData.socialLinks,
        hours: venueData.hours,
        dressCode: venueData.dressCode,
        musicGenres: venueData.musicGenres,
        dietaryOptions: venueData.dietaryOptions,
        offers: venueData.offers,
        // null removes a saved cover charge.
        coverCharge,
        // Written only when real: null would overwrite a good pin from a
        // previous save with an empty one.
        ...(typeof venueData.latitude === 'number' &&
        typeof venueData.longitude === 'number'
          ? { latitude: venueData.latitude, longitude: venueData.longitude }
          : {}),
      };

      // Reuse the existing doc when we have one (edit or a resaved draft),
      // otherwise create it — a new draft creates an unpublished venue.
      let targetId = venueId;
      if (targetId) {
        await updateVenue(targetId, corePayload);
      } else {
        targetId = await createVenue(
          { ...corePayload, images: [] },
          currentUser.uid
        );
        setVenueId(targetId);
      }

      const finalImages = await resolveImageUrls(targetId);
      // Only a freshly-picked clip needs uploading; an existing one already
      // carries its Cloudinary url and must survive an edit untouched.
      const finalVideo = video?.file
        ? await uploadVenueVideo(video.file, targetId)
        : video?.url || null;
      await updateVenue(targetId, { images: finalImages, video: finalVideo });
      // Reflect the now-uploaded urls locally so a later save in the same
      // session doesn't re-upload the same files.
      setImages(finalImages.map((url) => ({ url })));
      setVideo(finalVideo ? { url: finalVideo } : null);

      if (strict) {
        if (!hasTierAccess(tier, 'starter')) {
          showSuccess('Venue saved. Next, choose a plan to put it on the app.');
          navigate('/plans');
        } else {
          showSuccess(
            isEdit
              ? 'Venue updated successfully!'
              : 'Venue created. It goes live once BarHop approves it.'
          );
          navigate('/dashboard');
        }
      } else {
        showSuccess('Draft saved.');
        // Put the new id in the URL so this becomes a resumable edit and
        // subsequent saves target the same doc.
        if (!venueId) navigate(`/venue/edit/${targetId}`, { replace: true });
      }
    } catch (error) {
      showError(
        strict
          ? `Failed to save venue: ${error.message}`
          : 'Failed to save draft. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const goToNextStep = () => {
    if (currentStep === 1 && !identityLocked && !venueData.placeId) {
      showError('Find and select your venue on Foursquare to continue.');
      return;
    }
    if (currentStep < 4) setCurrentStep((prev) => prev + 1);
  };

  const goToPreviousStep = () => {
    if (currentStep > 1) setCurrentStep((prev) => prev - 1);
  };

  if (loadingVenue) {
    return (
      <div className="flex min-h-screen flex-1 flex-col items-center justify-center gap-4 bg-brand-ink p-12">
        <BrandSpinner />
        <p className="font-mono text-sm text-white/70">Loading your card…</p>
      </div>
    );
  }

  if (loadFailed) {
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-1 flex-col items-center justify-center gap-4 bg-brand-ink p-12"
      >
        <p className="font-mono text-sm text-white/70">
          We could not load this card. Check your connection and try again.
        </p>
        <button
          type="button"
          className={brandButton('primary', 'md')}
          onClick={retryLoad}
        >
          Try again
        </button>
      </div>
    );
  }

  // Preview reads image src strings off venueData.images; feed it the live
  // display urls without keeping images inside the form state.
  const previewData = {
    ...venueData,
    images: images.map((i) => i.url),
    video: video?.url || null,
  };

  return (
    <PageShell rings={RING_SETS.split} width="max-w-7xl">
      <div className="flex gap-8 max-lg:flex-col">
        <div className="flex w-1/2 items-center justify-center max-lg:w-full">
          <VenueCardPreview venueData={previewData} currentStep={currentStep} />
        </div>

        <div
          className={`${PANEL} flex w-1/2 flex-col gap-6 p-8 max-lg:w-full max-md:p-6`}
        >
          {/* Focus Mode Escape Hatch */}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="flex items-center gap-2 font-mono text-sm text-white/60 transition-colors hover:text-white"
            >
              <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
              Back to Dashboard
            </button>
            <span className="font-display text-sm font-bold uppercase tracking-wider text-white">
              Venue Setup
            </span>
          </div>

          <SegmentedRule variant="warm" />

          <div className="flex items-center justify-between gap-6">
            <div className="flex flex-1 gap-2">
              {[1, 2, 3, 4].map((step) => (
                <div
                  key={step}
                  className={`h-1.5 flex-1 rounded-full transition ${
                    currentStep >= step ? 'bg-brand-warm' : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
            {/* A live card has no draft: every save shows in the app at once,
                so it always gets the full checks. */}
            {!(isLive && currentStep === 4) && (
              <button
                type="button"
                className={brandButton('outline', 'sm', 'shrink-0')}
                onClick={() => persistVenue({ strict: isLive })}
                disabled={saving}
              >
                {isLive ? 'Save Changes' : 'Save Draft'}
              </button>
            )}
          </div>

          {currentStep === 1 && (
            <Step1Identity
              venueData={venueData}
              locked={identityLocked}
              updateVenueData={updateVenueData}
            />
          )}
          {currentStep === 2 && (
            <Step2Category
              venueData={venueData}
              updateVenueData={updateVenueData}
            />
          )}
          {currentStep === 3 && (
            <Step3Images
              images={images}
              setImages={setImages}
              video={video}
              setVideo={setVideo}
              videoUnlocked={videoUploads}
              tier={tier}
            />
          )}
          {currentStep === 4 && (
            <Step4Operations
              venueData={venueData}
              updateVenueData={updateVenueData}
              customBorders={customBorders}
              tier={tier}
            />
          )}

          <div className="mt-auto flex items-center justify-end gap-4 pt-2">
            {currentStep > 1 && (
              <button
                type="button"
                className={brandButton('outline', 'lg', 'mr-auto')}
                onClick={goToPreviousStep}
              >
                Back
              </button>
            )}
            {currentStep < 4 ? (
              <button
                type="button"
                className={brandButton('primary', 'lg')}
                onClick={goToNextStep}
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                className={brandButton('primary', 'lg')}
                onClick={() => persistVenue({ strict: true })}
                disabled={saving}
              >
                {saving
                  ? isEdit
                    ? 'Saving…'
                    : 'Creating Profile...'
                  : isEdit
                    ? 'Save Changes'
                    : 'Launch Venue'}
              </button>
            )}
          </div>
        </div>
      </div>
    </PageShell>
  );
}

// --- STEPS COMPONENTS ---

function Step1Identity({ venueData, updateVenueData, locked }) {
  const [query, setQuery] = useState(venueData.title || '');
  const [area, setArea] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const runSearch = async () => {
    if (!query.trim()) {
      setSearchError('Enter your venue name to search.');
      return;
    }
    // Without an area the search falls back to Johannesburg.
    if (!area.trim()) {
      setSearchError('Enter the suburb or city to search in.');
      return;
    }
    setSearching(true);
    setSearchError('');
    try {
      const found = await searchFoursquarePlaces({
        query: query.trim(),
        near: area.trim(),
      });
      setResults(found);
      if (found.length === 0) {
        setSearchError('No matches. Check the spelling or try a nearby suburb.');
      }
    } catch (err) {
      setSearchError(
        err.code === 'functions/resource-exhausted'
          ? err.message
          : 'Place search is unavailable right now. Try again.'
      );
    } finally {
      setSearching(false);
    }
  };

  const selectPlace = (place) => {
    updateVenueData('placeId', place.placeId);
    updateVenueData('title', place.name);
    if (place.address) updateVenueData('address', place.address);
    // Coordinates ride along on the same result the placeId came from — the
    // proxy already normalizes Foursquare's two geometry paths server-side
    // (functions/index.js), so there is nothing to unpick here. Without them
    // the consumer app falls back to a deterministic dummy pin ~3 km around
    // the JHB CBD, which is what its distance filter would then be filtering
    // on. Stored only when both are real numbers; a partial pair is no pin,
    // and must not leave an earlier place's pin behind.
    const hasPin =
      typeof place.latitude === 'number' && typeof place.longitude === 'number';
    updateVenueData('latitude', hasPin ? place.latitude : null);
    updateVenueData('longitude', hasPin ? place.longitude : null);
    setResults([]);
  };

  // "Change" must drop the coordinates too — a pin left over from the
  // previously confirmed place would silently attach to a different venue.
  const clearPlace = () => {
    updateVenueData('placeId', '');
    updateVenueData('latitude', null);
    updateVenueData('longitude', null);
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className={stepTitleClass}>Venue Identity &amp; Contact</h1>

      {venueData.placeId || locked ? (
        <div
          className={`${WELL} flex items-start justify-between gap-3 border-brand-green/40`}
        >
          <div className="flex items-start gap-2">
            <CheckBadgeIcon
              className="mt-0.5 h-5 w-5 shrink-0 text-brand-green"
              aria-hidden="true"
            />
            <div>
              <p className="font-mono text-sm font-bold text-white">
                {locked ? 'Approved by BarHop' : 'Listing matched on Foursquare'}
              </p>
              <p className="font-mono text-sm text-white/60">
                {venueData.title}
              </p>
              {locked && (
                <p className="mt-1 font-mono text-xs text-white/55">
                  The name and listing can no longer be changed here.{' '}
                  <a
                    href={supportMailto(`Change venue: ${venueData.title}`)}
                    className="font-bold text-brand-orange hover:underline"
                  >
                    Email support
                  </a>{' '}
                  to change them.
                </p>
              )}
            </div>
          </div>
          {!locked && (
            <button
              type="button"
              className="font-mono text-sm font-bold text-brand-orange hover:underline"
              onClick={clearPlace}
            >
              Change
            </button>
          )}
        </div>
      ) : (
        <div className={`${WELL} flex flex-col gap-3`}>
          <div>
            <p className="font-mono text-sm font-bold text-white">
              Find your venue&apos;s listing
            </p>
            <p className="font-mono text-xs text-white/55">
              We match your Foursquare listing so your card links to the
              app. BarHop checks each venue before it goes live.
            </p>
          </div>
          <BrandInput
            type="text"
            placeholder="Search by name (e.g. The Living Room)"
            aria-label="Venue name to search for"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <BrandInput
            type="text"
            placeholder="Suburb / city (e.g. Maboneng, Johannesburg)"
            aria-label="Suburb or city"
            required
            value={area}
            onChange={(e) => setArea(e.target.value)}
          />
          <button
            type="button"
            className={brandButton('outline', 'sm', 'self-start')}
            onClick={runSearch}
            disabled={searching}
          >
            {searching ? 'Searching…' : 'Search Foursquare'}
          </button>

          {searchError && (
            <p className="font-mono text-sm text-brand-pink">{searchError}</p>
          )}

          <a
            href={supportMailto('My venue is not listed on Foursquare')}
            className="self-start font-mono text-sm font-bold text-brand-orange hover:underline"
          >
            My venue isn&apos;t listed
          </a>

          {results.length > 0 && (
            <ul className="flex flex-col gap-2">
              {results.map((place) => (
                <li key={place.placeId}>
                  <button
                    type="button"
                    className="w-full rounded-lg border border-white/15 bg-white/[0.06] px-4 py-3 text-left transition hover:border-brand-orange"
                    onClick={() => selectPlace(place)}
                  >
                    <p className="font-mono text-sm font-bold text-white">
                      {place.name}
                    </p>
                    {place.address && (
                      <p className="font-mono text-xs text-white/55">
                        {place.address}
                      </p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <BrandInput
        type="text"
        placeholder="Venue Name"
        aria-label="Venue name"
        disabled={locked}
        value={venueData.title}
        onChange={(e) => updateVenueData('title', e.target.value)}
      />
      <BrandInput
        type="text"
        placeholder="Full Address"
        value={venueData.address}
        onChange={(e) => updateVenueData('address', e.target.value)}
      />
      <BrandInput
        type="tel"
        placeholder="Public Phone Number"
        value={venueData.phone}
        onChange={(e) => updateVenueData('phone', e.target.value)}
      />
      <BrandInput
        type="url"
        placeholder="Website URL"
        value={venueData.website}
        onChange={(e) => updateVenueData('website', e.target.value)}
      />
    </div>
  );
}

// THE canonical venue vocabulary, shared with the consumer app's
// VENUE_CATEGORIES and with CATEGORY_ALIASES in
// functions/refreshDistrictVenues.js. All three must agree: the app's genre
// filter excludes any venue whose tags don't overlap the user's selection, so
// a value one side can write and another can't select hides that venue from
// every search rather than merely mislabelling it.
const VENUE_CATEGORIES = [
  'bar',
  'club',
  'lounge',
  'pub',
  'cocktail bar',
  'wine bar',
  'rooftop',
  'live music',
  'restaurant',
  'sports bar',
  // Triggers the FPB X18 compliance flow in Settings → Legal & Compliance.
  // Deliberately has no CATEGORY_ALIASES entry: auto-created stubs bypass that
  // acceptance flow, so X18 venues reach the deck only by being claimed here.
  'adult entertainment',
];

const MAX_CATEGORIES = 3;

function Step2Category({ venueData, updateVenueData }) {
  const selected = venueData.categories;
  const atLimit = selected.length >= MAX_CATEGORIES;

  const toggleCategory = (cat) => {
    if (selected.includes(cat)) {
      updateVenueData(
        'categories',
        selected.filter((c) => c !== cat)
      );
    } else if (!atLimit) {
      updateVenueData('categories', [...selected, cat]);
    }
  };

  return (
    <div className="flex flex-col">
      <h1 className={stepTitleClass}>Venue Categories</h1>
      <p className="mb-4 mt-2 font-mono text-sm text-white/55">
        Select up to {MAX_CATEGORIES} categories — the first pick is your
        primary ({selected.length}/{MAX_CATEGORIES} selected)
      </p>
      <div className="grid grid-cols-3 gap-3 max-md:grid-cols-2">
        {VENUE_CATEGORIES.map((cat) => {
          const isSelected = selected.includes(cat);
          return (
            <button
              key={cat}
              type="button"
              data-testid={`category-${cat.replace(/\s+/g, '-')}`}
              disabled={!isSelected && atLimit}
              className={`rounded-lg border px-4 py-3 font-mono text-sm capitalize transition disabled:cursor-not-allowed disabled:opacity-40 ${
                isSelected
                  ? 'border-transparent bg-brand-warm font-bold text-white'
                  : 'border-white/20 bg-white/[0.06] text-white/70 hover:border-white/45 hover:text-white'
              }`}
              onClick={() => toggleCategory(cat)}
            >
              {cat.charAt(0).toUpperCase() + cat.slice(1)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Renders up to four image slots off the unified `images` model (each item
// is an existing `{ url }` or a freshly-picked `{ url, file }`). New picks
// get an object URL just for the thumbnail; the File rides along until a
// save uploads it. Existing images already carry their Cloudinary url, so
// editing a card no longer starts from an empty gallery.
function Step3Images({
  images,
  setImages,
  video,
  setVideo,
  videoUnlocked,
  tier,
}) {
  const [uploadError, setUploadError] = useState('');

  const handleImageUpload = (e) => {
    const files = Array.from(e.target.files);
    setUploadError('');
    const remainingSlots = 4 - images.length;
    const filesToAdd = files.slice(0, remainingSlots);

    if (files.length > remainingSlots) {
      setUploadError(
        `Only ${remainingSlots} more image(s) can be added (max 4).`
      );
    }

    setImages([
      ...images,
      ...filesToAdd.map((file) => ({ url: URL.createObjectURL(file), file })),
    ]);
  };

  const removeImage = (index) => {
    setImages(images.filter((_, i) => i !== index));
  };

  return (
    <div className="flex flex-col">
      <h1 className={`${stepTitleClass} mb-4`}>High-Resolution Media</h1>
      {uploadError && (
        <div
          className={`${WELL} mb-4 flex items-start gap-2 border-brand-pink/50 font-mono text-sm text-brand-pink`}
        >
          <ExclamationTriangleIcon
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          {uploadError}
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={`image-${index}`} className="aspect-square">
            {images[index] ? (
              <div className="relative h-full w-full overflow-hidden rounded-xl border border-white/15">
                <img
                  src={images[index].url}
                  alt={`Upload ${index}`}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white transition hover:bg-brand-pink"
                  onClick={() => removeImage(index)}
                  aria-label="Remove image"
                >
                  <XMarkIcon className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <label
                className="flex h-full w-full cursor-pointer items-center justify-center rounded-xl border border-dashed border-white/25 bg-white/[0.04] transition hover:border-brand-orange hover:bg-white/[0.08]"
                htmlFor={`image-upload-${index}`}
              >
                <PlusIcon className="h-8 w-8 text-white/40" aria-hidden="true" />
                <input
                  id={`image-upload-${index}`}
                  type="file"
                  accept="image/*"
                  multiple={index === 0}
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-2">
        <BrandLabel>Venue Video (7s loop):</BrandLabel>
        {videoUnlocked ? (
          <VideoUploader video={video} setVideo={setVideo} />
        ) : (
          <FeatureLocked
            variant="compact"
            requiredTier="pro"
            featureName="Venue Video"
            tier={tier || 'trial'}
          >
            <VideoUploader video={video} setVideo={() => {}} />
          </FeatureLocked>
        )}
      </div>
    </div>
  );
}

// Cloudinary caps the free tier well above this, but a swipe card that has to
// buffer is worse than one with no clip at all — so the limit is about the
// consumer's first impression, not about storage.
const MAX_VIDEO_MB = 15;

function VideoUploader({ video, setVideo }) {
  const [error, setError] = useState('');

  const handlePick = (e) => {
    const file = e.target.files[0];
    setError('');
    if (!file) return;
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      setError(`Keep it under ${MAX_VIDEO_MB}MB so the card loads instantly.`);
      return;
    }
    setVideo({ url: URL.createObjectURL(file), file });
  };

  if (video) {
    return (
      <div className="relative overflow-hidden rounded-xl border border-white/15">
        <video
          src={video.url}
          data-testid="venue-video-preview"
          className="h-40 w-full bg-black object-cover"
          muted
          loop
          playsInline
          controls
        />
        <button
          type="button"
          onClick={() => setVideo(null)}
          aria-label="Remove video"
          data-testid="venue-video-remove"
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white transition hover:bg-brand-pink"
        >
          <XMarkIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <>
      {error && (
        <p className="font-mono text-sm text-brand-pink" role="alert">
          {error}
        </p>
      )}
      <label
        htmlFor="video-upload"
        className="flex h-24 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-white/25 bg-white/[0.04] font-mono text-sm text-white/55 transition hover:border-brand-orange hover:bg-white/[0.08]"
      >
        <PlusIcon className="h-6 w-6 text-white/40" aria-hidden="true" />
        Add a short clip
        <input
          id="video-upload"
          type="file"
          accept="video/*"
          data-testid="venue-video-input"
          onChange={handlePick}
          className="hidden"
        />
      </label>
    </>
  );
}

// Premium swipe-card border options (Pro+). Keys persist to
// venue.cardBorderStyle and drive VenueCardPreview's live shell.
// Never rename the keys — they are stored in Firestore documents.
// ── Consumer-app discovery vocabularies ──────────────────────────────────────
// These MUST match the consumer app's lists character for character. Its
// filters lowercase both sides for genres and dietary, but compare dressCode
// with strict equality — a capitalised or space-separated value there would
// silently never match, hiding the venue from that filter rather than erroring.
// Mirrors DRESS_CODE_OPTIONS / DIETARY_OPTIONS / FILTER_GENRE_OPTIONS in
// BarHop-MobileApp/src/types.ts.

const DRESS_CODES = [
  { value: 'casual', label: 'Casual' },
  { value: 'smart-casual', label: 'Smart Casual' },
  { value: 'formal', label: 'Formal' },
];

// Folded into the SAME filter dimension as categories on the consumer side —
// the app unions categories + category + musicGenres into one tag list — so
// these widen a venue's reach rather than adding a separate axis.
const MUSIC_GENRES = ['amapiano', 'techno', 'house', 'rnb', 'hip-hop', 'jazz'];

const DIETARY_OPTIONS = [
  'halal',
  'vegetarian',
  'vegan',
  'gluten-free',
  'kosher',
  'pescatarian',
];

// Uncapped multi-select chip row, styled to match the category grid in step 2.
function ChipMultiSelect({ options, selected, onChange, testIdPrefix }) {
  const toggle = (value) =>
    onChange(
      selected.includes(value)
        ? selected.filter((v) => v !== value)
        : [...selected, value]
    );

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const isSelected = selected.includes(option);
        return (
          <button
            key={option}
            type="button"
            data-testid={`${testIdPrefix}-${option}`}
            aria-pressed={isSelected}
            onClick={() => toggle(option)}
            className={`rounded-full border px-4 py-2 font-mono text-sm capitalize transition ${
              isSelected
                ? 'border-transparent bg-brand-warm font-bold text-white'
                : 'border-white/20 bg-white/[0.06] text-white/70 hover:border-white/45 hover:text-white'
            }`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

// Seven day rows in the shape the consumer app reads. A close at or before the
// open is allowed: the app reads it as closing after midnight.
function HoursEditor({ hours, onChange }) {
  const setDay = (day, patch) =>
    onChange({ ...hours, [day]: { ...hours[day], ...patch } });

  const copyMonday = () =>
    onChange(
      Object.fromEntries(
        Object.keys(hours).map((day) => [day, { ...hours.monday }])
      )
    );

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-mono text-xs font-bold uppercase tracking-wider text-white/50">
        Opening Hours:
      </legend>
      <p className="font-mono text-xs text-white/50">
        Closing after midnight is fine, for example 20:00 to 02:00.
      </p>
      {Object.entries(hours).map(([day, value]) => (
        <div key={day} className="flex flex-wrap items-center gap-3">
          <span className="w-24 font-mono text-sm capitalize text-white/85">
            {day}
          </span>
          <BrandInput
            type="time"
            className="!w-32"
            aria-label={`${day} opening time`}
            value={value.open || ''}
            disabled={Boolean(value.closed)}
            onChange={(e) => setDay(day, { open: e.target.value })}
          />
          <BrandInput
            type="time"
            className="!w-32"
            aria-label={`${day} closing time`}
            value={value.close || ''}
            disabled={Boolean(value.closed)}
            onChange={(e) => setDay(day, { close: e.target.value })}
          />
          <label className="flex items-center gap-2 font-mono text-sm text-white/70">
            <input
              type="checkbox"
              aria-label={`${day} closed`}
              className="h-4 w-4 accent-brand-orange"
              checked={Boolean(value.closed)}
              onChange={(e) => setDay(day, { closed: e.target.checked })}
            />
            Closed
          </label>
        </div>
      ))}
      <button
        type="button"
        onClick={copyMonday}
        disabled={!dayIsSet(hours.monday)}
        className={brandButton('outline', 'sm', 'self-start')}
      >
        Copy Monday to all days
      </button>
    </fieldset>
  );
}

// The catalogue lives in src/data/cardBorders.js — adding a treatment there
// (and to its mirror in the consumer app) puts it in this grid automatically.
function BorderStyleGrid({ venueData, updateVenueData, tier }) {
  // Live catalog, so a border published in the admin Border Studio appears
  // here immediately — that is the whole point of the catalog.
  const { borders } = useBorderCatalog();
  return (
    <div className="grid grid-cols-3 gap-3 max-md:grid-cols-1">
      {selectableCardBorders(borders, 'card').map((style) => {
        // Per-border gating on top of the section-level `customBorders` gate:
        // a Pro venue sees the Pro treatments live and the Enterprise ones
        // locked, which is the upgrade prompt doing its own work.
        const locked = !hasTierAccess(tier, style.minTier);
        return (
          <button
            key={style.key}
            type="button"
            data-testid={`border-style-${style.key}`}
            disabled={locked}
            title={
              locked
                ? `${TIER_LABELS[style.minTier] ?? style.minTier} plan required`
                : undefined
            }
            className={`flex flex-col items-center gap-2 rounded-lg border px-4 py-4 transition ${
              venueData.cardBorderStyle === style.key
                ? 'border-brand-orange bg-white/[0.08]'
                : 'border-white/15 bg-white/[0.04] hover:border-white/35'
            } ${locked ? 'cursor-not-allowed opacity-45 hover:border-white/15' : ''}`}
            onClick={() =>
              !locked && updateVenueData('cardBorderStyle', style.key)
            }
          >
            {/* Built from the same spec as the real card, so a new treatment
                never needs a swatch drawn by hand. */}
            <span
              className="h-10 w-16 bg-black/40"
              style={cardBorderSwatchStyle(style)}
            />
            <span className="font-mono text-sm font-bold text-white">
              {style.name}
            </span>
            <span className="font-mono text-xs text-white/55">
              {locked
                ? `${TIER_LABELS[style.minTier] ?? style.minTier} only`
                : style.description}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Step4Operations({
  venueData,
  updateVenueData,
  customBorders,
  tier,
}) {
  const handleSocialChange = (platform, value) => {
    updateVenueData('socialLinks', {
      ...venueData.socialLinks,
      [platform]: value,
    });
  };

  return (
    <div className="flex max-h-[60vh] flex-col gap-6 overflow-y-auto pr-2.5">
      <h1 className={stepTitleClass}>Operations &amp; Socials</h1>

      <div className="flex flex-col gap-2">
        <BrandLabel>Description:</BrandLabel>
        <BrandTextarea
          className="resize-y"
          placeholder="Detail your venue's atmosphere, dress code, and minimum spends..."
          value={venueData.description}
          onChange={(e) => updateVenueData('description', e.target.value)}
          rows={4}
        />
      </div>

      <div className="flex flex-col gap-2">
        <BrandLabel>Social Links:</BrandLabel>
        <BrandInput
          type="url"
          placeholder="Instagram URL"
          value={venueData.socialLinks.instagram}
          onChange={(e) => handleSocialChange('instagram', e.target.value)}
        />
        <BrandInput
          type="url"
          placeholder="Facebook URL"
          value={venueData.socialLinks.facebook}
          onChange={(e) => handleSocialChange('facebook', e.target.value)}
        />
        <BrandInput
          type="url"
          placeholder="TikTok URL"
          value={venueData.socialLinks.tiktok}
          onChange={(e) => handleSocialChange('tiktok', e.target.value)}
        />
      </div>

      {/* --- Discovery filters ---------------------------------------------
          Optional, and the consumer app is lenient about missing values — so
          the cost of leaving these blank is reach, not visibility. That is the
          argument the copy makes, because it is the true one. */}
      <div className="flex flex-col gap-4 pt-2">
        <div>
          <BrandLabel>Discovery Filters:</BrandLabel>
          <p className="mt-1 font-mono text-xs text-white/50">
            Optional. Guests filter the swipe deck on these — a venue that sets
            them shows up in more searches.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <BrandLabel htmlFor="venue-dress-code">Dress Code</BrandLabel>
          <BrandSelect
            id="venue-dress-code"
            data-testid="venue-dress-code"
            value={venueData.dressCode}
            onChange={(e) => updateVenueData('dressCode', e.target.value)}
          >
            <option value="">No preference</option>
            {DRESS_CODES.map((code) => (
              <option key={code.value} value={code.value}>
                {code.label}
              </option>
            ))}
          </BrandSelect>
        </div>

        <div className="flex flex-col gap-2">
          <BrandLabel htmlFor="venue-cover-charge">
            Cover Charge (ZAR) — enter 0 for free entry
          </BrandLabel>
          <BrandInput
            id="venue-cover-charge"
            type="number"
            min="0"
            step="1"
            placeholder="Leave blank if it varies"
            data-testid="venue-cover-charge"
            value={venueData.coverCharge}
            onChange={(e) => updateVenueData('coverCharge', e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-2">
          <BrandLabel>Music Genres</BrandLabel>
          <ChipMultiSelect
            options={MUSIC_GENRES}
            selected={venueData.musicGenres}
            onChange={(next) => updateVenueData('musicGenres', next)}
            testIdPrefix="genre"
          />
        </div>

        <div className="flex flex-col gap-2">
          <BrandLabel>Dietary Options</BrandLabel>
          <ChipMultiSelect
            options={DIETARY_OPTIONS}
            selected={venueData.dietaryOptions}
            onChange={(next) => updateVenueData('dietaryOptions', next)}
            testIdPrefix="dietary"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2 pt-2">
        <BrandLabel>Premium Card Styling:</BrandLabel>
        {customBorders ? (
          <BorderStyleGrid
            venueData={venueData}
            updateVenueData={updateVenueData}
            tier={tier}
          />
        ) : (
          <FeatureLocked
            variant="compact"
            requiredTier="pro"
            featureName="Premium Card Styling"
            tier={tier || 'trial'}
          >
            <BorderStyleGrid
              venueData={venueData}
              updateVenueData={updateVenueData}
              tier={tier}
            />
          </FeatureLocked>
        )}
      </div>

      <HoursEditor
        hours={venueData.hours}
        onChange={(next) => updateVenueData('hours', next)}
      />
    </div>
  );
}

export default CreateVenue;
