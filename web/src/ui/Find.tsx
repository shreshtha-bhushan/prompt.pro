import type { Ref } from 'react';
import { Icon } from './icons';

export const Find = ({ label, value, onChange, ref }: { label: string; value: string; onChange: (value: string) => void; ref?: Ref<HTMLInputElement> }) => (
  <label className="find"><Icon name="find" size={18} /><input ref={ref} type="search" placeholder={label} aria-label={label} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} /></label>
);
