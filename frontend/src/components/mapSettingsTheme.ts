/**
 * One class table instead of a ternary on every element (SCRUM-221, moved here by SCRUM-368).
 *
 * `light` follows the selected base map, so the dialog reads on the OSM Standard roads and the white
 * chart sheet as well as on the dark bases; every pair was checked against its background at WCAG AA.
 */
export interface ModalTheme {
  panel: string;
  headerBorder: string;
  title: string;
  icon: string;
  close: string;
  label: string;
  link: string;
  option: string;
  optionTitle: string;
  description: string;
  note: string;
  info: string;
  infoPanel: string;
  input: string;
  subPanel: string;
  footer: string;
  footerButton: string;
  toggleOff: string;
  badgeFree: string;
  badgeKey: string;
  positive: string;
  danger: string;
}

export const DARK_THEME: ModalTheme = {
  panel: 'bg-dark-800 border-dark-600',
  headerBorder: 'border-dark-600',
  title: 'text-gray-100',
  icon: 'text-sky-400',
  close: 'text-gray-400 hover:text-gray-100 hover:bg-dark-700',
  label: 'text-gray-300',
  link: 'text-sky-400 hover:text-sky-300',
  option: 'border-dark-600 hover:bg-dark-700/50',
  optionTitle: 'text-gray-100',
  description: 'text-gray-400',
  note: 'text-gray-500',
  info: 'border-dark-600 text-gray-400 hover:bg-dark-700 hover:text-gray-100',
  infoPanel: 'border-dark-600/70 text-gray-400',
  input: 'bg-dark-900 border-dark-600 text-gray-100 placeholder:text-gray-500',
  subPanel: 'border-dark-600/70 bg-dark-900/40',
  footer: 'bg-dark-900 border-dark-600',
  footerButton: 'bg-dark-700 hover:bg-dark-600 text-gray-200',
  toggleOff: 'bg-dark-600',
  badgeFree: 'bg-emerald-950 text-emerald-400 border-emerald-800/40',
  badgeKey: 'bg-amber-950 text-amber-400 border-amber-800/40',
  positive: 'text-emerald-400',
  danger: 'text-red-400 hover:bg-red-950/40',
};

export const LIGHT_THEME: ModalTheme = {
  panel: 'bg-slate-50 border-slate-300',
  headerBorder: 'border-slate-300',
  title: 'text-slate-900',
  icon: 'text-sky-600',
  close: 'text-slate-500 hover:text-slate-900 hover:bg-slate-200',
  label: 'text-slate-600',
  link: 'text-sky-700 hover:text-sky-600',
  option: 'border-slate-300 hover:bg-slate-200/70',
  optionTitle: 'text-slate-900',
  description: 'text-slate-600',
  note: 'text-slate-500',
  info: 'border-slate-300 text-slate-500 hover:bg-slate-200 hover:text-slate-900',
  infoPanel: 'border-slate-300 text-slate-600',
  input: 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400',
  subPanel: 'border-slate-300 bg-white',
  footer: 'bg-slate-100 border-slate-300',
  footerButton: 'bg-slate-200 hover:bg-slate-300 text-slate-800',
  toggleOff: 'bg-slate-300',
  badgeFree: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  badgeKey: 'bg-amber-100 text-amber-800 border-amber-300',
  positive: 'text-emerald-700',
  danger: 'text-red-700 hover:bg-red-100',
};
