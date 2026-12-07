export interface AppColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primarySolid: string;
  primaryDark: string;
  primarySoft: string;
  primaryTextOn: string;
  secondary: string;
  secondarySolid: string;
  secondarySoft: string;
  secondaryTextOn: string;
  tertiary: string;
  tertiarySoft: string;
  tertiaryTextOn: string;
  success: string;
  successSolid: string;
  successSoft: string;
  successTextOn: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSolid: string;
  dangerSoft: string;
  dangerTextOn: string;
  info: string;
  infoSoft: string;
  shadow: string;
  overlay: string;
  tabBarBg: string;
  logoBadgeBg: string;
}

/**
 * Shumoukh Brand Palette (Light Mode — Calm Stone-Sage Surface):
 * Primary:    #153D21 (Deep Forest Green)
 * Secondary:  #9B4515 (Warm Burnt Copper)
 * Tertiary:   #542732 (Deep Royal Plum)
 * Background: #E3E7DB (Soft Stone-Sage Linen)
 * Surface:    #EEF1E8 (Muted Warm Sage-Ivory)
 */
export const lightColors: AppColors = {
  background: '#E3E7DB',
  surface: '#EEF1E8',
  surfaceAlt: '#DDE3D4',
  surfaceElevated: '#F4F6EF',
  border: '#C9D1BE',
  borderStrong: '#A9B59C',
  text: '#121E15',
  textSecondary: '#304034',
  textMuted: '#526255',
  primary: '#153D21',
  primarySolid: '#153D21',
  primaryDark: '#0D2915',
  primarySoft: '#D3E4D7',
  primaryTextOn: '#F4F6EF',
  secondary: '#9B4515',
  secondarySolid: '#9B4515',
  secondarySoft: '#F0DED0',
  secondaryTextOn: '#FBF8F5',
  tertiary: '#542732',
  tertiarySoft: '#E6D4D9',
  tertiaryTextOn: '#FBF7F8',
  success: '#17542A',
  successSolid: '#17542A',
  successSoft: '#D0E4D6',
  successTextOn: '#F4F6EF',
  warning: '#9B4515',
  warningSoft: '#F0DED0',
  danger: '#9E1931',
  dangerSolid: '#9E1931',
  dangerSoft: '#F0D3D9',
  dangerTextOn: '#FCF6F7',
  info: '#542732',
  infoSoft: '#E6D4D9',
  shadow: '#153D21',
  overlay: 'rgba(15, 29, 19, 0.58)',
  tabBarBg: '#EEF1E8',
  logoBadgeBg: '#F4F6EF',
};

/**
 * Shumoukh Eye-Comfort Dark Mode:
 * - Neutral matte charcoal surfaces (#121413 / #1A1D1B / #232724) with zero muddy green cast.
 * - Soft low-glare warm alabaster text (#E5E9E3) preventing harsh white halation.
 * - Deep dignified solid fills (#235333 / #7A3B16 / #7D2636) for buttons & active chips
 *   paired with muted desaturated sage/terracotta/plum tints for icons & text (all WCAG AA/AAA).
 */
export const darkColors: AppColors = {
  background: '#121413',
  surface: '#1A1D1B',
  surfaceAlt: '#232724',
  surfaceElevated: '#282D2A',
  border: '#2C312E',
  borderStrong: '#3C433F',
  text: '#E5E9E3',
  textSecondary: '#B4BBB3',
  textMuted: '#889189',
  primary: '#68A37A',
  primarySolid: '#235333',
  primaryDark: '#193C25',
  primarySoft: '#203025',
  primaryTextOn: '#EEF2EC',
  secondary: '#CF8858',
  secondarySolid: '#7A3B16',
  secondarySoft: '#2F2219',
  secondaryTextOn: '#FDF3EC',
  tertiary: '#C28595',
  tertiarySoft: '#2C2024',
  tertiaryTextOn: '#F8ECF0',
  success: '#6DA87E',
  successSolid: '#225433',
  successSoft: '#1E2D23',
  successTextOn: '#EEF2EC',
  warning: '#CF8858',
  warningSoft: '#2F2219',
  danger: '#DB7482',
  dangerSolid: '#7D2636',
  dangerSoft: '#311E22',
  dangerTextOn: '#FCECEF',
  info: '#C28595',
  infoSoft: '#2C2024',
  shadow: '#000000',
  overlay: 'rgba(0, 0, 0, 0.72)',
  tabBarBg: '#161917',
  logoBadgeBg: '#DCE1D8',
};
