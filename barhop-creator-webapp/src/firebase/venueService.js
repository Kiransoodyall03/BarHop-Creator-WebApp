import {
  getFirestore,
  doc,
  setDoc,
  collection,
  query,
  where,
  orderBy,
  getDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  addDoc,
  Timestamp,
  deleteField,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { CLOUDINARY_CONFIG } from '../config/cloudinary';
import { DEFAULT_BORDER_KEY, isWellFormedBorderKey } from '../data/cardBorders';

// Keeps malformed values out of the document. This is a SHAPE check, not a
// membership one — borders are published live from the Border Studio, so a key
// this build has never heard of is normal and must survive a save. Every
// renderer already falls back to the default for keys it cannot resolve.
const safeBorderKey = (key) =>
  isWellFormedBorderKey(key) ? key : DEFAULT_BORDER_KEY;

const db = getFirestore();

// ==============================
//  MEDIA UPLOADS
// ==============================

// Serves a phone-sized copy instead of the owner's full-size original.
const withTransform = (url, transform) =>
  url.replace('/upload/', `/upload/${transform}/`);

export async function uploadVenueImages(files, venueId) {
  const uploadPromises = files.map(async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset);
    formData.append('folder', `venues/${venueId}/images`);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`,
      { method: 'POST', body: formData }
    );

    if (!response.ok) throw new Error('Failed to upload image to Cloudinary');
    const data = await response.json();
    return withTransform(data.secure_url, 'f_auto,q_auto,c_limit,w_1080');
  });
  return Promise.all(uploadPromises);
}

// The consumer card plays a short looping clip behind the venue name — the
// "Premium Venue Card (7s Video)" the Pro plan sells. Cloudinary needs the
// video endpoint, not the image one: posting a video to /image/upload is
// rejected outright rather than transcoded.
export async function uploadVenueVideo(file, venueId) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset);
  formData.append('folder', `venues/${venueId}/video`);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/video/upload`,
    { method: 'POST', body: formData }
  );

  if (!response.ok) throw new Error('Failed to upload video to Cloudinary');
  const data = await response.json();
  return withTransform(
    data.secure_url,
    'du_7,q_auto,c_limit,w_720'
  ).replace(/\.[^./]+$/, '.mp4');
}

// ==============================
//  VENUE CORE OPERATIONS
// ==============================

export async function createVenue(venueData, ownerId) {
  const venueRef = doc(collection(db, 'venues'));
  const venueId = venueRef.id;

  const venueDoc = {
    id: venueId,
    placeId: venueData.placeId || '',
    ownerId: ownerId,
    name: venueData.name,
    address: venueData.address,
    phone: venueData.phone || '',
    website: venueData.website || '',
    // Primary category stays singular for consumer-app compatibility;
    // categories carries the full multi-select (up to 3).
    category:
      venueData.category ||
      (venueData.categories && venueData.categories[0]) ||
      '',
    categories:
      venueData.categories && venueData.categories.length > 0
        ? venueData.categories
        : venueData.category
          ? [venueData.category]
          : [],
    description: venueData.description,
    images: venueData.images || [],
    // Pro-tier looping clip on the consumer card; null until one is uploaded.
    video: venueData.video || null,
    hours: venueData.hours || {},
    socialLinks: venueData.socialLinks || {
      instagram: '',
      facebook: '',
      tiktok: '',
    },
    // --- Consumer-app discovery fields ---
    // This object is an explicit allowlist, NOT a spread of venueData, so any
    // field the consumer app reads has to be named here or it is silently
    // dropped at creation and only ever appears via a later updateVenue().
    dressCode: venueData.dressCode || '',
    musicGenres: venueData.musicGenres || [],
    dietaryOptions: venueData.dietaryOptions || [],
    offers: venueData.offers || [],
    // Coordinates and coverCharge are OMITTED rather than defaulted when
    // unknown: the app tests `typeof === 'number'` on all three, and 0 is a
    // meaningful coverCharge (free entry) that must not be faked.
    ...(typeof venueData.latitude === 'number' &&
    typeof venueData.longitude === 'number'
      ? { latitude: venueData.latitude, longitude: venueData.longitude }
      : {}),
    ...(typeof venueData.coverCharge === 'number'
      ? { coverCharge: venueData.coverCharge }
      : {}),
    subscriptionTier: 'trial', // Default B2B SaaS tier
    cardBorderStyle: safeBorderKey(venueData.cardBorderStyle),
    published: false,
    // Set to true only when an admin approves the venue.
    verified: false,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  };

  await setDoc(venueRef, venueDoc);
  return venueId;
}

export async function getVenueById(venueId) {
  const snap = await getDoc(doc(db, 'venues', venueId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function getVenuesByOwner(ownerId) {
  const venuesRef = collection(db, 'venues');
  const q = query(
    venuesRef,
    where('ownerId', '==', ownerId),
    orderBy('createdAt', 'desc')
  );
  const querySnapshot = await getDocs(q);

  return querySnapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  }));
}

export const updateVenue = async (venueId, data) => {
  const venueRef = doc(db, 'venues', venueId);
  await updateDoc(venueRef, {
    ...data,
    // Only when the caller is actually writing the field — an update that
    // does not touch styling must not resurrect it as 'default'.
    ...(data.cardBorderStyle !== undefined
      ? { cardBorderStyle: safeBorderKey(data.cardBorderStyle) }
      : {}),
    // A cleared cover charge must remove the old one: 0 would mean free entry.
    ...(data.coverCharge === null ? { coverCharge: deleteField() } : {}),
    updatedAt: Timestamp.now(),
  });
};

export const deleteVenue = async (venueId) => {
  await deleteDoc(doc(db, 'venues', venueId));
};

// ==============================
//  B2B OPERATIONS: VIP RESERVATIONS
// ==============================

export async function getTonightReservations(venueId) {
  // In a real app, you would query by today's date bounds.
  // For now, we fetch recent reservations ordered by date.
  const reservationsRef = collection(db, `venues/${venueId}/reservations`);
  const q = query(reservationsRef, orderBy('reservationDate', 'asc'));
  const querySnapshot = await getDocs(q);

  return querySnapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
    reservationDate: doc.data().reservationDate?.toDate(),
  }));
}

export async function createReservation(venueId, reservationData) {
  const reservationsRef = collection(db, `venues/${venueId}/reservations`);
  const newRes = {
    ...reservationData,
    venueId,
    status: reservationData.status || 'Pending',
    createdAt: Timestamp.now(),
  };
  const docRef = await addDoc(reservationsRef, newRes);
  return docRef.id;
}

// ==============================
//  B2B OPERATIONS: STAFF & PAYOUTS
// ==============================

export async function getVenueStaff(venueId) {
  const staffRef = collection(db, `venues/${venueId}/staff`);
  const q = query(staffRef, where('status', '==', 'Active'));
  const querySnapshot = await getDocs(q);

  return querySnapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  }));
}

// ==============================
//  B2B OPERATIONS: REVENUE ANALYTICS
// ==============================

export async function getRevenueAnalytics(venueId) {
  const analyticsRef = collection(db, `venues/${venueId}/analytics`);
  const q = query(analyticsRef, orderBy('date', 'desc')); // Add limits/bounds as needed
  const querySnapshot = await getDocs(q);

  return querySnapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
    date: doc.data().date?.toDate(),
  }));
}

// ==============================
//  B2B OPERATIONS: VERIFICATION (PAYSTACK SUBACCOUNT)
// ==============================

// Creates the owner's Paystack Subaccount from their SA bank details.
// Paystack validates the account synchronously, so a successful call
// means the owner is verified — the backend flips
// users/{uid}.verificationStatus to VERIFIED, which VerificationContext
// picks up live. Resolves to { success, subaccountCode }.
export const callCreatePaystackSubaccount = async ({
  businessName,
  settlementBank,
  accountNumber,
}) => {
  const createPaystackSubaccount = httpsCallable(
    getFunctions(),
    'createPaystackSubaccount'
  );
  const response = await createPaystackSubaccount({
    businessName,
    settlementBank,
    accountNumber,
  });
  return response.data;
};
