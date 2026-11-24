// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import seed from '../../supabase/seed/fake-abu-khalid-medicines.json';
import ScanPage from '../app/[lang]/scan/page';
import { parseMedicineId } from '../lib/contracts';
import { drugCatalog } from '../lib/contracts/drugs';
import * as reading from '../lib/reading';
import { shrinkPhoto } from '../lib/reading/shrink-photo';

const { loadOnboarding } = vi.hoisted(() => ({ loadOnboarding: vi.fn() }));
vi.mock('../lib/onboarding/server', () => ({ loadOnboarding }));
vi.mock('../lib/intake/actions', () => ({ saveScanSelection: vi.fn() }));
vi.mock('../lib/reading/shrink-photo', () => ({ shrinkPhoto: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openScan(fake = true, lang = 'en') {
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
  expect(shrinkPhoto).toHaveBeenCalledWith(photo);
  return resized;
}

test('the unchanged unreadable stub leads to manual search and a patient confirmation', async () => {
  const read = vi.spyOn(reading, 'readBox');
  await openScan(false);
  const resized = takePhoto();
  expect((await screen.findByRole('alert')).textContent).toContain('We couldn’t identify this medicine');
  expect(read).toHaveBeenCalledWith(resized, null);
  expect(screen.queryByRole('button', { name: 'Use the demo cache' })).toBeNull();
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
  fireEvent.change(screen.getByLabelText('How often do you take it?'), { target: { value: 'Unsure' } });
  fireEvent.click(screen.getByRole('button', { name: 'Yes, this is my medicine' }));
  expect(screen.getByText('Gliclazide')).toBeTruthy();
  expect(screen.getAllByText('Patient-entered')).toHaveLength(2);
  expect(screen.getByRole('link', { name: 'Continue to health questions' }).getAttribute('href')).toBe('/health');
  fireEvent.click(screen.getByRole('button', { name: 'Add another medicine' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review confirmed medicines' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove from list (Gliclazide)' }));
  expect(screen.getByRole('button', { name: 'Take a photo' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Continue to health questions' })).toBeNull();
});

test('a camera match shows the catalog photo, falls back to the capture, and allows rejection', async () => {
  const fixture = seed.medicines[0];
  const product = drugCatalog.drugs.find((drug) => drug.id === fixture.productId);
  if (!product?.activeIngredient.value) throw new Error('Missing seed medicine');
  const id = parseMedicineId(fixture.id);
  const missing = { value: null, reason: 'Missing in the demo product' };
  const field = { value: product.activeIngredient.value, confidence: 1 };
  vi.spyOn(reading, 'readBox').mockResolvedValueOnce({
    kind: 'read', fake: true,
    fields: { brand: field, activeIngredient: field, strength: field, form: field },
    match: {
      medicine: {
        id, productId: product.id, activeIngredient: field.value, strength: missing, form: missing,
        frequency: missing, photo: missing, matchConfidence: 1, tagId: missing,
      },
      confirmation: { kind: 'unconfirmed', medicineId: id, reason: 'Awaiting patient answer' },
    },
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
  expect(screen.getByText('Simulated scan')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'No, this is not my medicine' }));
  expect(document.activeElement).toBe(screen.getByRole('searchbox', { name: 'Medicine name' }));
  expect(screen.queryByRole('link', { name: 'Continue to health questions' })).toBeNull();
});

test('the Arabic demo cache reaches the same confirmation step and leaves unknown details empty', async () => {
  await openScan(true, 'ar');
  fireEvent.click(screen.getByRole('button', { name: 'استخدم نتائج العرض المحفوظة' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gliclazide ممتد المفعول' }));
  expect(screen.getByRole('heading', { name: 'هل هذا دواؤك؟' })).toBeTruthy();
  expect(screen.getByText('نتيجة محفوظة للعرض التجريبي')).toBeTruthy();
  expect(screen.getByLabelText('التركيز المكتوب على العلبة')).toHaveProperty('value', '');
  expect(screen.getByLabelText('كم مرة تستخدم هذا الدواء؟')).toHaveProperty('value', '');
  fireEvent.click(screen.getByRole('button', { name: 'نعم، هذا دوائي' }));
  expect(screen.getByRole('link', { name: 'متابعة إلى الأسئلة الصحية' }).getAttribute('href')).toBe('/ar/health');
});
