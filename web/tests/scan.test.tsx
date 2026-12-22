// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import seed from '../../supabase/seed/fake-abu-khalid-medicines.json';
import ScanPage from '../app/[lang]/scan/page';
import type { CurrentMedicine } from '../lib/console-review/model';
import { drugCatalog } from '../lib/contracts/drugs';
import * as reading from '../lib/reading';
import { readCode } from '../lib/reading/barcode';
import { shrinkPhoto } from '../lib/reading/shrink-photo';

const { loadOnboarding, loadCurrentMedicines } = vi.hoisted(() => ({ loadOnboarding: vi.fn(), loadCurrentMedicines: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../lib/onboarding/server', () => ({ loadOnboarding }));
vi.mock('../lib/intake/server', () => ({ loadCurrentMedicines }));
vi.mock('../lib/supabase/actions', () => ({ signOut: vi.fn(), switchCaregiverAccount: vi.fn() }));
vi.mock('../lib/reading/barcode', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/reading/barcode')>(), readCode: vi.fn(),
}));
vi.mock('../lib/reading/shrink-photo', () => ({ shrinkPhoto: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openScan(fake = true, lang = 'en', current: CurrentMedicine[] | null = []) {
  loadCurrentMedicines.mockResolvedValue(current);
  const id = seed.medicines[0].id;
  loadOnboarding.mockResolvedValue({
    kind: 'ready', fake, consent: true, keepPhotos: false,
    patient: { id, language: lang, ageYears: 62, weightKg: 70, city: 'Doha', pharmacyId: id },
    pharmacies: [{ id }],
  });
  render(await ScanPage({ params: Promise.resolve({ lang }) }));
}

function takePhoto(label = 'Take a photo') {
  const resized = new Blob(['resized'], { type: 'image/jpeg' });
  vi.mocked(shrinkPhoto).mockResolvedValueOnce(resized);
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:scan-test'), revokeObjectURL: vi.fn(),
  }));
  const camera = screen.getByLabelText(label);
  expect(camera.getAttribute('capture')).toBe('environment');
  expect(camera.getAttribute('accept')).toBe('image/*');
  const photo = new File(['original'], 'box.jpg', { type: 'image/jpeg' });
  fireEvent.change(camera, { target: { files: [photo] } });
  return { resized, photo };
}

test('an unavailable upload leads to manual search and a patient confirmation', async () => {
  vi.mocked(readCode).mockResolvedValueOnce({ kind: 'no-code', reason: 'not-found' });
  const read = vi.spyOn(reading, 'readBox').mockResolvedValueOnce({ kind: 'unreadable', reason: 'upload-failed' });
  await openScan(false);
  const { resized, photo } = takePhoto();
  expect((await screen.findByRole('alert')).textContent).toContain('We couldn’t identify this medicine');
  expect(readCode).toHaveBeenCalledWith(photo);
  expect(shrinkPhoto).toHaveBeenCalledWith(photo);
  expect(read).toHaveBeenCalledWith(resized, null, false);
  expect(screen.queryByRole('button', { name: 'Use demo medicines' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Continue to health questions' })).toBeNull();

  const search = screen.getByRole('searchbox', { name: 'Medicine name' });
  fireEvent.change(search, { target: { value: 'metformin' } });
  expect(screen.getByRole('button', { name: 'Metformin' })).toBeTruthy();
  expect(screen.queryByText(/3 times daily/)).toBeNull();
  fireEvent.change(search, { target: { value: 'gliclazide mr' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gliclazide Extended release' }));
  expect(screen.getByRole('heading', { name: 'Is this your medicine?' })).toBeTruthy();
  expect(screen.getByText('Extended release')).toBeTruthy();
  const photoSource = screen.getByRole('img', { name: 'Product box photo' }).getAttribute('src');
  expect(new URL(photoSource ?? '', window.location.origin).pathname).toBe('/boxes/apo-gliclazide-mr.jpg');
  fireEvent.change(screen.getByLabelText('Strength printed on the box'), { target: { value: 'See box' } });
  fireEvent.change(screen.getByLabelText('How many times a day do you take it?'), { target: { value: 'Unsure' } });
  fireEvent.click(screen.getByRole('button', { name: 'Yes, this is my medicine' }));
  expect(screen.getByText('Gliclazide')).toBeTruthy();
  expect(screen.getByText('Strength:').parentElement?.textContent).toBe('Strength: See box');
  expect(screen.getByText('Times a day:').parentElement?.textContent).toBe('Times a day: Unsure');
  expect(screen.getByRole('link', { name: 'Continue to health questions' }).getAttribute('href')).toBe('/health');
  fireEvent.click(screen.getByRole('button', { name: 'Add another medicine' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review added medicines' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove from list (Gliclazide)' }));
  expect(screen.getByRole('button', { name: 'Take a photo' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Continue to health questions' })).toBeNull();
});

test('a camera match shows the catalog photo, falls back to the capture, and allows rejection', async () => {
  const fixture = seed.medicines[0];
  const product = drugCatalog.drugs.find((drug) => drug.id === fixture.productId);
  if (!product?.activeIngredient.value) throw new Error('Missing seed medicine');
  vi.mocked(readCode).mockResolvedValueOnce({ kind: 'no-code', reason: 'not-found' });
  vi.spyOn(reading, 'readBox').mockResolvedValueOnce({
    kind: 'matched', productId: product.id, receipt: 'test-receipt',
  });
  await openScan();
  takePhoto();
  expect(await screen.findByRole('heading', { name: 'Is this your medicine?' })).toBeTruthy();
  const productPhoto = screen.getByRole('img', { name: 'Product box photo' });
  expect(new URL(productPhoto.getAttribute('src') ?? '', window.location.origin).pathname)
    .toBe('/boxes/lantus-solostar.jpg');
  fireEvent.error(productPhoto);
  expect(screen.getByRole('img', { name: 'Your box photo' }).getAttribute('src')).toBe('blob:scan-test');
  expect(screen.getByText('Injection')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'No, this is not my medicine' }));
  expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Medicine name' }));
  expect(screen.queryByRole('link', { name: 'Continue to health questions' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Review added medicines' }));
  expect(screen.getByText('Unconfirmed medicine')).toBeTruthy();
});

test('the Arabic demo medicines reach the same confirmation step and leave unknown details empty', async () => {
  await openScan(true, 'ar');
  fireEvent.click(screen.getByRole('button', { name: 'استخدم أدوية تجريبية' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gliclazide ممتد المفعول' }));
  expect(screen.getByRole('heading', { name: 'هل هذا دواؤك؟' })).toBeTruthy();
  expect(screen.getByText('دواء تجريبي')).toBeTruthy();
  expect(screen.getByLabelText('التركيز المكتوب على العلبة')).toHaveProperty('value', '');
  expect(screen.getByLabelText('كم مرة تستخدم هذا الدواء في اليوم؟')).toHaveProperty('value', '');
  fireEvent.click(screen.getByRole('button', { name: 'نعم، هذا دوائي' }));
  expect(screen.getByRole('link', { name: 'متابعة إلى الأسئلة الصحية' }).getAttribute('href')).toBe('/ar/health');
});

test('manual selection after a disagreement retains the review status and scanned evidence', async () => {
  vi.mocked(readCode).mockResolvedValueOnce({ kind: 'no-code', reason: 'conflicting-gtins' });
  const read = vi.spyOn(reading, 'readBox').mockResolvedValueOnce({ kind: 'unconfirmed', receipt: 'test-receipt' });
  await openScan(false);
  const { resized } = takePhoto();
  await screen.findByRole('alert');
  expect(read).toHaveBeenCalledWith(resized, null, true);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Medicine name' }), { target: { value: 'metformin' } });
  fireEvent.click(screen.getByRole('button', { name: 'Metformin' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, this is my medicine' }));
  expect(screen.getByText('Unconfirmed medicine')).toBeTruthy();

  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', send);
  fireEvent.click(screen.getByRole('link', { name: 'Continue to health questions' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/couldn’t save/i);
  const options = send.mock.calls[0]?.[1];
  expect(options?.method).toBe('PUT');
  expect(options?.body).toBeInstanceOf(FormData);
  const body = options?.body;
  if (!(body instanceof FormData)) throw new Error('Missing scan submission');
  expect(JSON.parse(String(body.get('selections')))).toMatchObject({
    selections: [{ productId: 'metformin', source: 'camera', receipt: 'test-receipt' }],
  });
  const submittedPhoto = body.get('photo-0');
  expect(submittedPhoto).toBeInstanceOf(Blob);
  if (submittedPhoto instanceof Blob) expect(submittedPhoto.size).toBe(resized.size);
});

test('a patient with a plan starts from all of their current medicines', async () => {
  const saved = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', saved);
  await openScan(false, 'en', [
    { productId: 'metformin', name: 'metformin 500 mg', strength: '500 mg', timesPerDay: 3 },
    { productId: 'levodopa', name: 'levodopa', strength: null, timesPerDay: 2 },
  ]);
  expect(screen.getByText(/These medicines are in your plan now/)).toBeTruthy();
  expect(screen.getByText('500 mg')).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Continue to health questions' }));
  await screen.findByRole('alert');
  const form = saved.mock.calls[0][1]?.body;
  if (!(form instanceof FormData)) throw new Error('The scan was not sent as a form');
  expect(JSON.parse(String(form.get('selections'))).selections).toEqual([
    { productId: 'metformin', source: 'manual', answer: 'yes', strength: '500 mg', frequency: '3', receipt: null },
    { productId: 'levodopa', source: 'manual', answer: 'yes', strength: null, frequency: '2', receipt: null },
  ]);
});

test('a current medicine that the list cannot hold is named', async () => {
  await openScan(false, 'en', [
    { productId: 'metformin', name: 'metformin 500 mg', strength: '500 mg', timesPerDay: 3 },
    { productId: 'gone-from-the-catalog', name: 'digoxin 125 micrograms', strength: '125 micrograms', timesPerDay: 1 },
  ]);
  expect(screen.getByText(/We couldn’t add these medicines from your plan/)).toBeTruthy();
  expect(screen.getByText('digoxin 125 micrograms')).toBeTruthy();
});

test('the scan step stays closed when the current medicines cannot be read', async () => {
  await openScan(false, 'en', null);
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Take a photo' })).toBeNull();
});
