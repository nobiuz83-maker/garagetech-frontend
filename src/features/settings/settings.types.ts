import type { Address } from '../addresses/address.types';
export type PricingMethod = 'fixed' | 'hourly' | 'estimate';
export interface ServicePricing {
  serviceId: string;
  method: PricingMethod;
  fixedPriceCents: number;
  hourlyRateCents: number | null;
  estimatedMinutes: number;
  currency: 'CAD';
}

export interface AppliedPricing extends ServicePricing {
  serviceName: string;
  appliedHourlyRateCents: number;
  manualPriceCents: number | null;
}

export interface GarageSettings {
  garage: {
    addressDetails?: Address;
    tradeName: string; legalName: string; street: string; city: string; province: string;
    postalCode: string; country: string; phone: string; email: string; website: string;
    neq: string; gstNumber: string; qstNumber: string; logo: string; currency: 'CAD';
  };
  generalHourlyRateCents: number;
  pricingAdjustments?: { travelFeeCents: number; minimumFeeCents: number; discountCents: number; surchargeCents: number };
  appointments: {
    bookingLeadMinutes?: number;
    workDays: number[]; openingTime: string; closingTime: string;
    defaultDurationMinutes: number; intervalMinutes: number;
    breakStart: string; breakEnd: string; preventOverlaps: boolean;
  };
  taxes: { gst: { registered: boolean; ratePercent: number; registrationEffectiveDate?: string; rateEffectiveDate?: string }; qst: { registered: boolean; ratePercent: number; registrationEffectiveDate?: string; rateEffectiveDate?: string } };
  preferences: { dateFormat: 'short' | 'long'; };
}
