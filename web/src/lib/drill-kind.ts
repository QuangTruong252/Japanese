export const isCheckpointOnly = (q: { use?: 'checkpoint' }): boolean => q.use === 'checkpoint';

export const isDrill = (q: { id: string }): boolean => q.id.startsWith('drill-');

export const isKanjiReading = (q: { id: string }): boolean => q.id.startsWith('mc-read-') || /^drill-d\d+-read-/.test(q.id);
