// @vitest-environment jsdom
import { beforeEach,afterEach,describe,it,expect,vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { getProducts,getProductCategories,saveProduct } from '../products/product.storage';
import type { ProductInput } from '../products/product.types';
import { saveSupplier,getSuppliers } from '../suppliers/supplier.storage';
import { savePurchase,receivePurchase,saveSupplierReturn,purchaseTotals } from '../purchases/purchase.service';
import { getInventory,INVENTORY_KEY } from './inventory.storage';
import { stockFor,adjustStock,transferStock,saveLocation,interventionStock } from './inventory.service';
import { saveIntervention,getInterventions } from '../service/service.storage';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { exportInventoryBackup,importInventoryBackup } from './inventory.backup';
import { margins,units,allocate } from './inventory.math';
import { inventoryAlerts,inventoryReport,csvExport } from './inventory.reports';
beforeEach(()=>vi.stubGlobal('localStorage',createTestStorage()));afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function setup(){
 const supplier=saveSupplier({tradeName:'Parts Test',legalName:'',accountNumber:'',contact:'',phone:'',email:'',website:'',paymentTerms:'Net 30',currency:'CAD',notes:'',active:true});
 const input:ProductInput={sku:'PART-1',name:'Filter',description:'',categoryId:getProductCategories().find(c=>c.code==='ENGINE')!.id,subcategoryId:'',brand:'Test',manufacturerPartNumber:'M1',oemReference:'',alternativeReferences:[],barcode:'',primarySupplierId:supplier.id,unit:'unit',kind:'stocked',purchasePriceCents:1000,salePriceCents:2000,currency:'CAD',minimumQuantity:2,location:'',photo:'',notes:'',active:true,locksmith:{transponderType:'',radioFrequency:'',bladeType:'',fccId:'',icReference:'',buttonCount:null,remoteType:'',manufacturerCompatibility:'',compatibleYears:'',xhorseReference:'',autelReference:''},compatibilities:[]};
 const product=saveProduct(input);const locationId=getInventory().locations[0].id;
 const order=savePurchase({supplierId:supplier.id,date:'2026-11-11',expectedDate:'2026-11-12',lines:[{id:crypto.randomUUID(),productId:product.id,quantityUnits:10000,unitPriceCents:1000,discountCents:0}],shippingCents:100,taxesCents:0,notes:'',status:'ordered',acquisitionAllocation:'value'});
 return{supplier,product,locationId,order};
}
function receive(quantity=10,reference='REC-1',cost=1000){const data=setup();const receipt=receivePurchase({purchaseId:data.order.id,reference,date:'2026-11-11',locationId:data.locationId,lines:[{lineId:data.order.lines[0].id,quantityUnits:units(quantity),unitCostCents:cost}]});return{...data,receipt};}
function intervention(productId:string,quantity=2){const client=addClient({firstName:'Ada',lastName:'Test',phone:'',email:''},{make:'Toyota',model:'Yaris',year:2020,vin:'',licensePlate:''});return saveIntervention({clientId:client.id,vehicleId:getVehicles()[0].id,appointmentId:'',startDate:'2026-11-11',endDate:'',description:'Repair',diagnosis:'',parts:[{id:crypto.randomUUID(),productId,name:'Filter snapshot',quantity,unitPrice:20,appliedCostCents:1000}],laborHours:1,hourlyRate:80,status:'planned',notes:''});}

describe('purchases and inventory ledger',()=>{
 it('creates suppliers and orders without creating stock, calculates exact totals and immutable numbers',()=>{const{product,order}=setup();expect(getSuppliers()).toHaveLength(1);expect(order.number).toBe('PO-2026-000001');expect(stockFor(product.id).physicalUnits).toBe(0);expect(stockFor(product.id).orderedUnits).toBe(10000);expect(purchaseTotals(order).totalCents).toBe(10100);expect(()=>savePurchase({...order,notes:'Changed'},order.id)).toThrow('purchaseLocked');});
 it('receives partial and complete shipments, allocates freight exactly and calculates weighted cost',()=>{
  const{product,order,locationId}=setup();const lineId=order.lines[0].id;
  receivePurchase({purchaseId:order.id,reference:'A',date:'2026-11-11',locationId,lines:[{lineId,quantityUnits:4000,unitCostCents:1000}]});
  expect(getInventory().orders[0].status).toBe('partiallyReceived');expect(stockFor(product.id)).toMatchObject({physicalUnits:4000,valueCents:4040,averageCostCents:1010,orderedUnits:6000});
  receivePurchase({purchaseId:order.id,reference:'B',date:'2026-11-12',locationId,lines:[{lineId,quantityUnits:6000,unitCostCents:2000}]});
  expect(getInventory().orders[0].status).toBe('received');expect(stockFor(product.id)).toMatchObject({physicalUnits:10000,valueCents:16100,averageCostCents:1610,orderedUnits:0});
 });
 it('prevents duplicate references and over-receipts without partial writes',()=>{const{order,locationId}=setup();const first={purchaseId:order.id,reference:'A',date:'2026-11-11',locationId,lines:[{lineId:order.lines[0].id,quantityUnits:1000,unitCostCents:1000}]};receivePurchase(first);const raw=localStorage.getItem(INVENTORY_KEY);expect(()=>receivePurchase(first)).toThrow('alreadyProcessed');expect(()=>receivePurchase({...first,reference:'B',lines:[{...first.lines[0],quantityUnits:10000}]})).toThrow('overReceipt');expect(localStorage.getItem(INVENTORY_KEY)).toBe(raw);});
 it('rolls back the entire logical receipt when persistence fails',()=>{const{order,locationId,product}=setup();const raw=localStorage.getItem(INVENTORY_KEY);vi.spyOn(localStorage,'setItem').mockImplementationOnce(()=>{throw new Error('quota');});expect(()=>receivePurchase({purchaseId:order.id,reference:'A',date:'2026-11-11',locationId,lines:[{lineId:order.lines[0].id,quantityUnits:1000,unitCostCents:1000}]})).toThrow('commerceStorage');expect(localStorage.getItem(INVENTORY_KEY)).toBe(raw);expect(stockFor(product.id).physicalUnits).toBe(0);});
 it('separates reservations, consumption and explicit returns and prevents duplicate deductions',()=>{
  const{product,locationId}=receive();const job=intervention(product.id);const lineId=job.parts[0].id;
  interventionStock(job.id,lineId,'reserve',locationId);expect(stockFor(product.id)).toMatchObject({physicalUnits:10000,reservedUnits:2000,availableUnits:8000});
  expect(()=>interventionStock(job.id,lineId,'reserve',locationId)).toThrow('alreadyProcessed');
  interventionStock(job.id,lineId,'consume',locationId);expect(stockFor(product.id)).toMatchObject({physicalUnits:8000,reservedUnits:0,availableUnits:8000});
  expect(()=>interventionStock(job.id,lineId,'consume',locationId)).toThrow('alreadyProcessed');
  const consumed=getInterventions()[0];expect(consumed.parts[0].consumedCostCents).toBe(2020);
  saveIntervention({...consumed,status:'cancelled'},job.id);expect(stockFor(product.id).physicalUnits).toBe(8000);
  interventionStock(job.id,lineId,'return',locationId);expect(stockFor(product.id)).toMatchObject({physicalUnits:10000,valueCents:10100});expect(()=>interventionStock(job.id,lineId,'return',locationId)).toThrow('alreadyProcessed');
 });
 it('releases reservations atomically on cancellation without consuming stock',()=>{const{product,locationId}=receive();const job=intervention(product.id);interventionStock(job.id,job.parts[0].id,'reserve',locationId);const current=getInterventions()[0];saveIntervention({...current,status:'cancelled'},job.id);expect(stockFor(product.id)).toMatchObject({physicalUnits:10000,reservedUnits:0});expect(getInventory().movements.filter(m=>m.type==='release')).toHaveLength(1);});
 it('rejects insufficient stock and editing reserved or consumed quantities',()=>{const{product,locationId}=receive();const job=intervention(product.id,11);expect(()=>interventionStock(job.id,job.parts[0].id,'reserve',locationId)).toThrow('insufficientStock');const raw=localStorage.getItem(INVENTORY_KEY);expect(()=>interventionStock(job.id,job.parts[0].id,'consume',locationId)).toThrow('insufficientStock');expect(localStorage.getItem(INVENTORY_KEY)).toBe(raw);const smaller=saveIntervention({...job,parts:[{...job.parts[0],quantity:2}]},job.id);interventionStock(job.id,smaller.parts[0].id,'reserve',locationId);expect(()=>saveIntervention({...getInterventions()[0],parts:[]},job.id)).toThrow('stockLineLocked');});
 it('preserves sale and cost snapshots after product repricing or deactivation',()=>{const{product,locationId}=receive();const job=intervention(product.id);interventionStock(job.id,job.parts[0].id,'consume',locationId);const before=getInterventions()[0].parts[0];saveProduct({...product,purchasePriceCents:5000,salePriceCents:9000,active:false},product.id);expect(getInterventions()[0].parts[0]).toEqual(before);expect(getProducts()[0].priceHistory).toHaveLength(2);});
 it('transfers physical quantities and value atomically without changing global balances',()=>{const{product,locationId}=receive();saveLocation('Service truck');const target=getInventory().locations[1].id;const before=stockFor(product.id);transferStock(product.id,locationId,target,3,'Restock truck');expect(stockFor(product.id).physicalUnits).toBe(before.physicalUnits);expect(stockFor(product.id).valueCents).toBe(before.valueCents);expect(stockFor(product.id,getInventory(),target).physicalUnits).toBe(3000);const history=getInventory().movements.filter(m=>m.type.startsWith('transfer'));expect(history).toHaveLength(2);expect(history[0].documentId).toBe(history[1].documentId);});
 it('confirms physical counts and preserves prior movements',()=>{const{product,locationId}=receive();const before=getInventory().movements[0];expect(()=>adjustStock(product.id,locationId,5,'Count',false)).toThrow('confirmationRequired');adjustStock(product.id,locationId,5,'Count',true);expect(stockFor(product.id).physicalUnits).toBe(5000);expect(getInventory().movements[0]).toEqual(before);expect(getInventory().movements[1].type).toBe('correction');});
 it('tracks supplier returns and credits without deducting stock twice',()=>{const{product,locationId,receipt}=receive();const draft={number:'RMA-1',receiptId:receipt.id,productId:product.id,quantity:2,reason:'Defect',status:'sent' as const,creditCents:2000,locationId};const sent=saveSupplierReturn(draft);expect(stockFor(product.id).physicalUnits).toBe(8000);saveSupplierReturn({...draft,status:'credited'},sent.id);expect(stockFor(product.id).physicalUnits).toBe(8000);expect(getInventory().movements.filter(m=>m.type==='supplierReturn')).toHaveLength(1);});
 it('allocates cents with deterministic remainders and distinguishes margin from markup',()=>{expect(allocate(100,[1,1,1])).toEqual([34,33,33]);expect(margins(1000,1500).grossMarginPercent).toBeCloseTo(100/3);expect(margins(1000,1500).markupPercent).toBe(50);expect(margins(0,0)).toEqual({grossMarginPercent:null,markupPercent:null});expect(units('1.125')).toBe(1125);expect(()=>units('1.0001')).toThrow('quantityInvalid');});
 it('exports and restores backups and rejects conflicts or invalid references without data loss',()=>{receive();const backup=exportInventoryBackup();const before=getInventory();localStorage.clear();importInventoryBackup(backup,true);expect(getInventory()).toEqual(before);expect(getProducts()).toHaveLength(1);expect(getSuppliers()).toHaveLength(1);importInventoryBackup(backup,true);expect(getProducts()).toHaveLength(1);const bad=JSON.parse(backup);bad.products[0].name='Conflicting';expect(()=>importInventoryBackup(JSON.stringify(bad),true)).toThrow('backupConflict');expect(getProducts()[0].name).toBe('Filter');});
 it('provides alerts, dated reports and safe CSV without placing orders',()=>{const{product,locationId}=receive();adjustStock(product.id,locationId,0,'Count',true);expect(inventoryAlerts().some(a=>a.type==='outOfStock')).toBe(true);expect(inventoryReport('outOfStock',{from:'',to:'',categoryId:'',supplierId:''})[0].quantity).toBe(0);expect(csvExport([{name:'=FORMULA',quantity:-1}])).toContain("'=FORMULA");expect(getInventory().orders).toHaveLength(1);});
});

it('keeps cancellation and reservation release atomic when a write fails',()=>{
 const{product,locationId}=receive();const job=intervention(product.id);interventionStock(job.id,job.parts[0].id,'reserve',locationId);const before=localStorage.getItem(INVENTORY_KEY);const current=getInterventions()[0];
 vi.spyOn(localStorage,'setItem').mockImplementationOnce(()=>{throw new Error('quota');});expect(()=>saveIntervention({...current,status:'cancelled'},job.id)).toThrow('commerceStorage');expect(localStorage.getItem(INVENTORY_KEY)).toBe(before);expect(getInterventions()[0].status).toBe('planned');expect(stockFor(product.id).reservedUnits).toBe(2000);
});
it('restores client and vehicle dependencies together with historical intervention prices',()=>{
 const{product,locationId}=receive();const job=intervention(product.id);interventionStock(job.id,job.parts[0].id,'consume',locationId);const before=getInterventions()[0];const backup=exportInventoryBackup();localStorage.clear();importInventoryBackup(backup,true);expect(getInterventions()[0]).toEqual(before);expect(getVehicles()).toHaveLength(1);expect(stockFor(product.id).physicalUnits).toBe(8000);
});
it('restores all keys on a failed multi-key backup import',()=>{
 receive();const backup=exportInventoryBackup();localStorage.clear();localStorage.setItem('unrelated','preserve');
 const set=localStorage.setItem.bind(localStorage);let calls=0;vi.spyOn(localStorage,'setItem').mockImplementation((key,value)=>{calls++;if(calls===3)throw new Error('quota');set(key,value);});
 expect(()=>importInventoryBackup(backup,true)).toThrow('commerceStorage');expect(localStorage.getItem('unrelated')).toBe('preserve');expect(getProducts()).toEqual([]);expect(getInventory().movements).toEqual([]);
});
it('uses the exact weighted carrying value rather than rounding a unit cost before consumption',()=>{
 const{product,order,locationId}=setup();const lineId=order.lines[0].id;
 receivePurchase({purchaseId:order.id,reference:'fractional-cost',date:'2026-11-11',locationId,lines:[{lineId,quantityUnits:3000,unitCostCents:1000}]});
 // 3 units carry 3030 cents; a 0.125-unit consumption carries 126 cents, rounded once.
 const job=intervention(product.id,0.125);interventionStock(job.id,job.parts[0].id,'consume',locationId);expect(getInterventions()[0].parts[0].consumedCostCents).toBe(126);expect(stockFor(product.id).valueCents).toBe(2904);
});
it('migrates a version-zero inventory envelope in memory and rejects duplicate or contradictory movement imports',()=>{
 const{product}=receive();const state=getInventory();localStorage.setItem(INVENTORY_KEY,JSON.stringify({...state,version:0}));expect(getInventory().version).toBe(1);expect(JSON.parse(localStorage.getItem(INVENTORY_KEY)!).version).toBe(0);
 const backup=JSON.parse(exportInventoryBackup());backup.inventory.movements[0].physicalDeltaUnits=-10000;expect(()=>importInventoryBackup(JSON.stringify(backup),true)).toThrow();expect(stockFor(product.id).physicalUnits).toBe(10000);
});
