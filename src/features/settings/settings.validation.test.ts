// @vitest-environment jsdom
import { emptyAddress } from '../addresses/address.utils';
import { beforeEach,afterEach,describe,it,expect,vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { defaultSettings,getSettings,saveSettings,SETTINGS_KEY,validateAppointmentSchedule } from './settings.storage';
import { validNeq,validGst,validQst,validCanadianPhone,validEmail,validWebsite,validateSettings,normalizedSettings,validateServicePrice } from './settings.validation';
import { taxAmountCents } from './tax.math';
function valid(){const s=defaultSettings();s.garage.legalName='Ada Test';return s;}
beforeEach(()=>vi.stubGlobal('localStorage',createTestStorage()));afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});
describe('syntactic identifiers, never official attribution or active registration',()=>{
 it.each(['','1234567890','123 456 7890'])('accepts optional syntactic NEQ %s',value=>expect(validNeq(value)).toBe(true));
 it.each(['123456789','12345678901','12345a7890'])('rejects malformed NEQ %s',value=>expect(validNeq(value)).toBe(false));
 it.each(['','123456789RT0001','123 456 789 rt 0002'])('accepts syntactic GST/HST %s',value=>expect(validGst(value)).toBe(true));
 it.each(['123456789','123456789RC0001','343252'])('rejects incomplete or wrong-program GST/HST %s',value=>expect(validGst(value)).toBe(false));
 it.each(['','1234567890TQ0001','123 456 7890 tq 0002'])('accepts syntactic QST %s',value=>expect(validQst(value)).toBe(true));
 it.each(['1234567890','1234567890RT0001','564768'])('rejects malformed QST %s',value=>expect(validQst(value)).toBe(false));
 it('distinguishes a federal BN from a full GST/HST account and never fabricates suffixes',()=>{const s=valid();s.garage.gstNumber='123456789';expect(validateSettings(s)).toContainEqual({path:'garage.gstNumber',key:'gstBnOnly',params:undefined});expect(normalizedSettings(s).garage.gstNumber).toBe('123456789');});
});
describe('shared settings validation',()=>{
 it.each(['8197191940','819-719-1940','(819) 719-1940','+1 819-719-1940','8197191940 poste 123','8197191940 ext. 45'])('accepts Canadian numbering-plan format %s',value=>expect(validCanadianPhone(value)).toBe(true));
 it.each(['123','+33 123456789','8197191940<script>','1111111111'])('rejects invalid phone %s',value=>expect(validCanadianPhone(value)).toBe(false));
 it('validates modern emails and safe HTTP(S) syntax without external checks',()=>{expect(validEmail('name+work@example.technology')).toBe(true);expect(validEmail('name @example.ca')).toBe(false);expect(validWebsite('HTTPS://example.ca/test')).toBe(true);expect(validWebsite('javascript:alert(1)')).toBe(false);expect(validWebsite('example.ca')).toBe(false);});
 it('requires commercial and legal names but permits a sole proprietor name and configurable lengths',()=>{const s=valid();s.garage.tradeName='  ';s.garage.legalName='';expect(validateSettings(s).map(i=>i.key)).toEqual(['tradeNameRequired','legalNameRequired']);s.garage.tradeName='ViCarTech';s.garage.legalName='Ada Tremblay';expect(validateSettings(s)).toEqual([]);expect(validateSettings(s,{businessNameMax:3,legalNameMax:150})[0].key).toBe('maxLength');});
 it('requires independent tax account numbers only when registered and preserves reference rates',()=>{const s=valid();expect(validateSettings(s)).toEqual([]);s.taxes.gst.registered=true;expect(validateSettings(s).map(i=>i.key)).toEqual(['gstRequired']);s.garage.gstNumber='123456789RT0001';s.taxes.qst.registered=true;expect(validateSettings(s).map(i=>i.key)).toEqual(['qstRequired']);s.garage.qstNumber='1234567890TQ0001';expect(validateSettings(s)).toEqual([]);});
 it('normalizes names and identifiers only on successful explicit save and retains phone extensions',()=>{const s=valid();s.garage.tradeName='  ViCarTech  ';s.garage.neq='123 456 7890';s.garage.gstNumber='123456789 rt 0001';s.garage.qstNumber='1234567890 tq 0001';s.garage.phone='8197191940 poste 12';s.garage.addressDetails={...emptyAddress('Address'),country:'Canada',countryCode:'ca',province:'Québec',provinceCode:'qc',source:'manual',manualConfirmed:true};saveSettings(s);expect(getSettings().garage.addressDetails).toMatchObject({countryCode:'CA',provinceCode:'QC'});expect(getSettings().garage).toMatchObject({tradeName:'ViCarTech',neq:'1234567890',gstNumber:'123456789RT0001',qstNumber:'1234567890TQ0001',phone:'8197191940 poste 12'});});
 it('reads legacy invalid business values without modification and refuses partial global writes',()=>{const s=valid();s.garage.email='old-invalid';s.garage.neq='123';const raw=JSON.stringify(s);localStorage.setItem(SETTINGS_KEY,raw);expect(getSettings().garage.email).toBe('old-invalid');expect(localStorage.getItem(SETTINGS_KEY)).toBe(raw);expect(()=>saveSettings(s)).toThrow('settingsInvalid');expect(localStorage.getItem(SETTINGS_KEY)).toBe(raw);s.garage.email='';s.garage.neq='';saveSettings(s);expect(getSettings().garage.email).toBe('');});
 it('reports paths for money, durations, pauses and tax rates rather than a generic validation banner',()=>{const s=valid();s.generalHourlyRateCents=-1;s.appointments.closingTime='07:00';s.appointments.breakStart='06:00';s.appointments.breakEnd='06:30';s.taxes.qst.ratePercent=101;const paths=validateSettings(s).map(i=>i.path);expect(paths).toContain('generalHourlyRateCents');expect(paths).toContain('appointments.closingTime');expect(paths).toContain('appointments.breakStart');expect(paths).toContain('taxes.qst.ratePercent');});
 it('validates postal format, not real address existence, with optional geographic coordinates',()=>{const s=valid();s.garage.addressDetails={formatted:'123 test',houseNumber:'123',street:'Test',city:'Test',province:'Québec',country:'Canada',countryCode:'CA',provinceCode:'QC',postalCode:'g9n1a1',source:'manual',manualConfirmed:true};expect(validateSettings(s)).toEqual([]);s.garage.addressDetails.postalCode='bad';expect(validateSettings(s).some(i=>i.key==='postal')).toBe(true);});
 it('accepts optional effective dates, validates real dates and preserves old settings shapes',()=>{const s=valid();expect(s.taxes.gst.registrationEffectiveDate).toBeUndefined();s.taxes.gst.rateEffectiveDate='2026-02-30';expect(validateSettings(s).map(i=>i.key)).toContain('date');s.taxes.gst.rateEffectiveDate='2026-02-28';expect(validateSettings(s)).toEqual([]);});
 it('validates configured fees and service durations without modifying historical interventions',()=>{const s=valid();s.pricingAdjustments={travelFeeCents:12550,minimumFeeCents:0,discountCents:0,surchargeCents:-1};expect(validateSettings(s).map(i=>i.path)).toContain('pricingAdjustments.surchargeCents');expect(validateServicePrice({serviceId:'x',method:'fixed',fixedPriceCents:-1,hourlyRateCents:null,estimatedMinutes:0,currency:'CAD'}).map(i=>i.path)).toEqual(['fixedPriceCents','estimatedMinutes']);});
 it('calculates tax arithmetic with exact cent rounding and never applies unregistered taxes',()=>{expect(taxAmountCents(10000,9.975,true)).toBe(998);expect(taxAmountCents(10,5,true)).toBe(1);expect(taxAmountCents(10000,5,false)).toBe(0);expect(taxAmountCents(10000,9.975,false)).toBe(0);expect(()=>taxAmountCents(100,101,true)).toThrow('amountInvalid');});
});

it('enforces a configured booking lead time for newly scheduled times without changing existing appointments',()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-11-11T13:00:00.000Z'));
 const s=valid();s.appointments.bookingLeadMinutes=60;
 expect(()=>validateAppointmentSchedule({date:'2026-11-11',startTime:'08:30',endTime:'09:30'},s)).toThrow('bookingLead');
 expect(()=>validateAppointmentSchedule({date:'2026-11-11',startTime:'09:00',endTime:'10:00'},s)).not.toThrow();
});
