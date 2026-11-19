import { describe, expect, it } from 'vitest';
import { appointmentStartInstant } from './appointment.time';

describe('Toronto appointment civil times', () => {
  it('resolves the correct winter and summer offsets', () => {
    expect(appointmentStartInstant('2027-01-12', '09:00')?.toISOString()).toBe('2027-01-12T14:00:00.000Z');
    expect(appointmentStartInstant('2027-07-12', '09:00')?.toISOString()).toBe('2027-07-12T13:00:00.000Z');
  });
  it('rejects a nonexistent spring time and keeps a repeated fall time on its civil day', () => {
    expect(appointmentStartInstant('2027-03-14', '02:30')).toBeNull();
    expect(appointmentStartInstant('2027-11-07', '01:30')?.toISOString()).toBe('2027-11-07T05:30:00.000Z');
  });
});
