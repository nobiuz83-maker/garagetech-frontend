export const statusColors = { scheduled: '#455a64', confirmed: '#1565c0', inProgress: '#9c5700', completed: '#2e7d32', cancelled: '#b71c1c' };
export function dateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
