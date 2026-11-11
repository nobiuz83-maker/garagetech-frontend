import { useState } from 'react';
import { TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { units } from './inventory.math';
export default function QuantityField({label,valueUnits,onChange,disabled=false}:{label:string;valueUnits:number;onChange:(value:number)=>void;disabled?:boolean}) {
 const {t}=useTranslation();const [text,setText]=useState(Number.isFinite(valueUnits)?String(valueUnits/1000):'');const [invalid,setInvalid]=useState(false);
 return <TextField label={label} value={text} disabled={disabled} error={invalid} helperText={invalid?t('commerce:quantityInvalid'):undefined} slotProps={{htmlInput:{inputMode:'decimal'}}} onChange={e=>{
  setText(e.target.value);try{onChange(units(e.target.value));setInvalid(false);}catch{onChange(NaN);setInvalid(true);}
 }}/>;
}
