import { Moon, Sunrise, Sunset } from 'lucide-react';

// The labelled example and the active plan share a visual key.
export const patientSlots = [
  { id: 'suhoor', Icon: Sunrise, tone: 'bg-sky text-simulated-ink' },
  { id: 'iftar', Icon: Sunset, tone: 'bg-dawn text-amber-ink' },
  { id: 'night', Icon: Moon, tone: 'bg-evening text-dusk' },
] as const;
