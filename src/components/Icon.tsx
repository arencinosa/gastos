import { createElement, type ComponentType } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideProps } from 'lucide-react-native';
import ArrowDownIcon from 'lucide-react-native/icons/arrow-down';
import ArrowLeftRightIcon from 'lucide-react-native/icons/arrow-left-right';
import ArrowUpIcon from 'lucide-react-native/icons/arrow-up';
import ArrowUpFromLineIcon from 'lucide-react-native/icons/arrow-up-from-line';
import BanIcon from 'lucide-react-native/icons/ban';
import BanknoteIcon from 'lucide-react-native/icons/banknote';
import BellIcon from 'lucide-react-native/icons/bell';
import BriefcaseIcon from 'lucide-react-native/icons/briefcase';
import Building2Icon from 'lucide-react-native/icons/building-2';
import BusIcon from 'lucide-react-native/icons/bus';
import CalendarIcon from 'lucide-react-native/icons/calendar';
import FolderOpenIcon from 'lucide-react-native/icons/folder-open';
import FilesIcon from 'lucide-react-native/icons/files';
import TrendingDownIcon from 'lucide-react-native/icons/trending-down';
import SearchIcon from 'lucide-react-native/icons/search';
import SquareIcon from 'lucide-react-native/icons/square';
import SquareCheckIcon from 'lucide-react-native/icons/square-check';
import CameraIcon from 'lucide-react-native/icons/camera';
import CarIcon from 'lucide-react-native/icons/car';
import ChartColumnIcon from 'lucide-react-native/icons/chart-column';
import CheckIcon from 'lucide-react-native/icons/check';
import Undo2Icon from 'lucide-react-native/icons/undo-2';
import ChevronDownIcon from 'lucide-react-native/icons/chevron-down';
import ChevronLeftIcon from 'lucide-react-native/icons/chevron-left';
import ChevronRightIcon from 'lucide-react-native/icons/chevron-right';
import ChevronUpIcon from 'lucide-react-native/icons/chevron-up';
import ChevronsLeftIcon from 'lucide-react-native/icons/chevrons-left';
import ChevronsRightIcon from 'lucide-react-native/icons/chevrons-right';
import CircleSlashIcon from 'lucide-react-native/icons/circle-slash';
import CoffeeIcon from 'lucide-react-native/icons/coffee';
import CopyIcon from 'lucide-react-native/icons/copy';
import CreditCardIcon from 'lucide-react-native/icons/credit-card';
import DramaIcon from 'lucide-react-native/icons/drama';
import EyeIcon from 'lucide-react-native/icons/eye';
import EyeOffIcon from 'lucide-react-native/icons/eye-off';
import FileTextIcon from 'lucide-react-native/icons/file-text';
import GemIcon from 'lucide-react-native/icons/gem';
import GiftIcon from 'lucide-react-native/icons/gift';
import GlobeIcon from 'lucide-react-native/icons/globe';
import GraduationCapIcon from 'lucide-react-native/icons/graduation-cap';
import HandshakeIcon from 'lucide-react-native/icons/handshake';
import HotelIcon from 'lucide-react-native/icons/hotel';
import HourglassIcon from 'lucide-react-native/icons/hourglass';
import HouseIcon from 'lucide-react-native/icons/house';
import ImageIcon from 'lucide-react-native/icons/image';
import LandmarkIcon from 'lucide-react-native/icons/landmark';
import LaptopIcon from 'lucide-react-native/icons/laptop';
import LifeBuoyIcon from 'lucide-react-native/icons/life-buoy';
import LockIcon from 'lucide-react-native/icons/lock';
import LuggageIcon from 'lucide-react-native/icons/luggage';
import MailIcon from 'lucide-react-native/icons/mail';
import MapIcon from 'lucide-react-native/icons/map';
import MapPinIcon from 'lucide-react-native/icons/map-pin';
import MartiniIcon from 'lucide-react-native/icons/martini';
import MountainSnowIcon from 'lucide-react-native/icons/mountain-snow';
import PackageIcon from 'lucide-react-native/icons/package';
import PartyPopperIcon from 'lucide-react-native/icons/party-popper';
import PencilIcon from 'lucide-react-native/icons/pencil';
import PiggyBankIcon from 'lucide-react-native/icons/piggy-bank';
import PlaneIcon from 'lucide-react-native/icons/plane';
import PresentationIcon from 'lucide-react-native/icons/presentation';
import PlusIcon from 'lucide-react-native/icons/plus';
import PointerIcon from 'lucide-react-native/icons/pointer';
import PrinterIcon from 'lucide-react-native/icons/printer';
import ReceiptIcon from 'lucide-react-native/icons/receipt';
import RepeatIcon from 'lucide-react-native/icons/repeat';
import SettingsIcon from 'lucide-react-native/icons/settings';
import ShipIcon from 'lucide-react-native/icons/ship';
import ShoppingBagIcon from 'lucide-react-native/icons/shopping-bag';
import ShoppingCartIcon from 'lucide-react-native/icons/shopping-cart';
import TargetIcon from 'lucide-react-native/icons/target';
import TentIcon from 'lucide-react-native/icons/tent';
import TicketIcon from 'lucide-react-native/icons/ticket';
import TrainFrontIcon from 'lucide-react-native/icons/train-front';
import TreePalmIcon from 'lucide-react-native/icons/tree-palm';
import TreePineIcon from 'lucide-react-native/icons/tree-pine';
import TrendingUpIcon from 'lucide-react-native/icons/trending-up';
import TrophyIcon from 'lucide-react-native/icons/trophy';
import TriangleAlertIcon from 'lucide-react-native/icons/triangle-alert';
import UserIcon from 'lucide-react-native/icons/user';
import UsersIcon from 'lucide-react-native/icons/users';
import UtensilsIcon from 'lucide-react-native/icons/utensils';
import WashingMachineIcon from 'lucide-react-native/icons/washing-machine';
import WineIcon from 'lucide-react-native/icons/wine';
import LogOutIcon from 'lucide-react-native/icons/log-out';
import XIcon from 'lucide-react-native/icons/x';
import BeerIcon from 'lucide-react-native/icons/beer';
import CarTaxiFrontIcon from 'lucide-react-native/icons/car-taxi-front';
import FuelIcon from 'lucide-react-native/icons/fuel';
import HospitalIcon from 'lucide-react-native/icons/hospital';
import LightbulbIcon from 'lucide-react-native/icons/lightbulb';
import MagnetIcon from 'lucide-react-native/icons/magnet';
import MusicIcon from 'lucide-react-native/icons/music';
import PillIcon from 'lucide-react-native/icons/pill';
import PuzzleIcon from 'lucide-react-native/icons/puzzle';
import RouteIcon from 'lucide-react-native/icons/route';
import ShirtIcon from 'lucide-react-native/icons/shirt';
import SquareParkingIcon from 'lucide-react-native/icons/square-parking';
import WrenchIcon from 'lucide-react-native/icons/wrench';
import { Text } from './Text';
import type { ListField } from '../lib/listFields';
import type { EventKind } from '../lib/types';
import { colors, currentScheme, readable } from '../lib/theme';

/**
 * Iconos de línea (Lucide) de la app. Se importan uno a uno para no meter en
 * el paquete los miles que trae la librería.
 */
const ICONS = {
  receipt: ReceiptIcon,
  luggage: LuggageIcon,
  users: UsersIcon,
  chart: ChartColumnIcon,
  settings: SettingsIcon,
  chevronDown: ChevronDownIcon,
  chevronLeft: ChevronLeftIcon,
  chevronRight: ChevronRightIcon,
  chevronUp: ChevronUpIcon,
  chevronsLeft: ChevronsLeftIcon,
  chevronsRight: ChevronsRightIcon,
  plus: PlusIcon,
  camera: CameraIcon,
  image: ImageIcon,
  fileText: FileTextIcon,
  eye: EyeIcon,
  eyeOff: EyeOffIcon,
  x: XIcon,
  check: CheckIcon,
  copy: CopyIcon,
  undo: Undo2Icon,
  arrowUp: ArrowUpIcon,
  arrowDown: ArrowDownIcon,
  pencil: PencilIcon,
  bell: BellIcon,
  alert: TriangleAlertIcon,
  card: CreditCardIcon,
  user: UserIcon,
  repeat: RepeatIcon,
  pin: MapPinIcon,
  calendar: CalendarIcon,
  trendingUp: TrendingUpIcon,
  lock: LockIcon,
  ban: BanIcon,
  bank: LandmarkIcon,
  pointer: PointerIcon,
  printer: PrinterIcon,
  mail: MailIcon,
  globe: GlobeIcon,
  spread: ArrowLeftRightIcon,
  noAverage: CircleSlashIcon,
  pending: HourglassIcon,
  upload: ArrowUpFromLineIcon,
  folder: FolderOpenIcon,
  files: FilesIcon,
  handshake: HandshakeIcon,
  banknote: BanknoteIcon,
  partyPopper: PartyPopperIcon,
  target: TargetIcon,
  square: SquareIcon,
  search: SearchIcon,
  squareCheck: SquareCheckIcon,
  briefcase: BriefcaseIcon,
  map: MapIcon,
  palm: TreePalmIcon,
  graduationCap: GraduationCapIcon,
  presentation: PresentationIcon,
  trophy: TrophyIcon,
  logOut: LogOutIcon,
} satisfies Record<string, ComponentType<LucideProps>>;

export type IconName = keyof typeof ICONS;

/** Datos de la lista de gastos que se muestran con un ícono (ver lib/listFields). */
export const LIST_FIELD_ICONS: Partial<Record<ListField, IconName>> = {
  group: 'users',
  paidBy: 'card',
  myShare: 'user',
  spread: 'spread',
  noAverage: 'noAverage',
};

/** Icono de cada tipo de evento. */
export const EVENT_KIND_ICONS: Record<EventKind, IconName> = {
  business: 'briefcase',
  tourism: 'map',
  vacation: 'palm',
  party: 'partyPopper',
  workshop: 'graduationCap',
  conference: 'presentation',
  family: 'users',
  sport: 'trophy',
};

/** Emojis de las categorías, eventos y objetivos que tienen un icono de línea equivalente. */
const EMOJI_ICONS: Record<string, ComponentType<LucideProps>> = {
  '🍽️': UtensilsIcon,
  '🍽': UtensilsIcon,
  '☕': CoffeeIcon,
  '🍹': MartiniIcon,
  '🛒': ShoppingCartIcon,
  '🛍️': ShoppingBagIcon,
  '🛍': ShoppingBagIcon,
  '🚌': BusIcon,
  '✈️': PlaneIcon,
  '✈': PlaneIcon,
  '🏨': HotelIcon,
  '🗺️': MapIcon,
  '🗺': MapIcon,
  '🎟️': TicketIcon,
  '🎟': TicketIcon,
  '🎭': DramaIcon,
  '🧺': WashingMachineIcon,
  '🧾': ReceiptIcon,
  '💱': ArrowLeftRightIcon,
  '📦': PackageIcon,
  '💼': BriefcaseIcon,
  '🎁': GiftIcon,
  '💰': PiggyBankIcon,
  '💸': BanknoteIcon,
  '🍺': BeerIcon,
  '💃': MusicIcon,
  '👕': ShirtIcon,
  '🧲': MagnetIcon,
  '🚕': CarTaxiFrontIcon,
  '⛽': FuelIcon,
  '🅿️': SquareParkingIcon,
  '🅿': SquareParkingIcon,
  '🛣️': RouteIcon,
  '🛣': RouteIcon,
  '💊': PillIcon,
  '🏥': HospitalIcon,
  '💡': LightbulbIcon,
  '🔧': WrenchIcon,
  '🧩': PuzzleIcon,
  '🧳': LuggageIcon,
  '🎯': TargetIcon,
  '🏠': HouseIcon,
  '🚗': CarIcon,
  '🎓': GraduationCapIcon,
  '💍': GemIcon,
  '🛟': LifeBuoyIcon,
  '💻': LaptopIcon,
  '🏖️': TreePalmIcon,
  '🏖': TreePalmIcon,
  '🌴': TreePalmIcon,
  '🏔️': MountainSnowIcon,
  '🏔': MountainSnowIcon,
  '⛷️': MountainSnowIcon,
  '⛷': MountainSnowIcon,
  '🏙️': Building2Icon,
  '🏙': Building2Icon,
  '🚆': TrainFrontIcon,
  '🛳️': ShipIcon,
  '🛳': ShipIcon,
  '🏕️': TentIcon,
  '🏕': TentIcon,
  '🎄': TreePineIcon,
  '🎉': PartyPopperIcon,
  '👨‍👩‍👧': UsersIcon,
  '👥': UsersIcon,
  '🍷': WineIcon,
  '🗽': LandmarkIcon,
  '🗼': LandmarkIcon,
  '🏛️': LandmarkIcon,
  '🏛': LandmarkIcon,
  '🤝': HandshakeIcon,
  '💳': CreditCardIcon,
  '🏦': LandmarkIcon,
  '📅': CalendarIcon,
  '🗓️': CalendarIcon,
  '🗓': CalendarIcon,
  '🔁': RepeatIcon,
  '🔄': RepeatIcon,
  '📈': TrendingUpIcon,
  '📉': TrendingDownIcon,
};

/**
 * Un emoji por cada icono de línea distinto (el primero del mapa), para ofrecerlos
 * en los selectores sin repetir dibujos.
 */
export const ICON_EMOJIS: string[] = Object.entries(EMOJI_ICONS)
  .filter(([, icon], i, all) => all.findIndex(([, o]) => o === icon) === i)
  .map(([e]) => e);

/** Quita el selector de variante (U+FE0F), que algunos emojis llevan y otros no. */
const bare = (e: string) => e.replace(/\uFE0F/g, '');

/** Icono de línea para un emoji elegido por el usuario, o null si no hay equivalente. */
export function iconForEmoji(emoji: string | null | undefined): ComponentType<LucideProps> | null {
  if (!emoji) return null;
  const e = emoji.trim();
  return EMOJI_ICONS[e] ?? EMOJI_ICONS[bare(e)] ?? EMOJI_ICONS[bare(e) + '\uFE0F'] ?? null;
}

export function Icon({
  name,
  size = 20,
  color = colors.text,
  strokeWidth = 1.8,
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return createElement(ICONS[name], { size, color, strokeWidth });
}

/**
 * El icono de una categoría, evento u objetivo: el de línea equivalente si lo
 * hay, o el emoji tal cual (los que elige el usuario pueden ser cualquiera).
 */
export function Glyph({
  emoji,
  size = 16,
  color = colors.text,
  fallback,
  strokeWidth = 1.8,
}: {
  emoji: string | null | undefined;
  size?: number;
  color?: string;
  /** Si no hay emoji. */
  fallback?: IconName;
  strokeWidth?: number;
}) {
  const C = iconForEmoji(emoji);
  // createElement: el icono sale de una tabla fija, no se crea un componente nuevo en cada render
  if (C) return createElement(C, { size, color: readable(color), strokeWidth });
  if (emoji) return <Text style={{ fontSize: size * 0.95, lineHeight: size * 1.2 }}>{emoji}</Text>;
  return fallback ? <Icon name={fallback} size={size} color={readable(color)} strokeWidth={strokeWidth} /> : null;
}

/** Cuadrado redondeado con el color de la categoría y su icono: el «avatar» de un gasto. */
export function CategoryBadge({
  emoji,
  color,
  size = 40,
  fallback = 'banknote',
  style,
}: {
  emoji: string | null | undefined;
  color: string | null | undefined;
  size?: number;
  fallback?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const tint = readable(color ?? colors.muted);
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          // en oscuro, un fondo algo más marcado para que el cuadrado se vea sobre la tarjeta
          backgroundColor: tint + (currentScheme() === 'dark' ? '2E' : '1F'),
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Glyph emoji={emoji} size={Math.round(size * 0.5)} color={tint} fallback={fallback} strokeWidth={2} />
    </View>
  );
}

/** Icono dentro de una línea de texto, alineado con las letras. */
export function InlineIcon({ name, emoji, size = 13, color }: { name?: IconName; emoji?: string | null; size?: number; color?: string }) {
  return (
    <View style={{ width: size, height: size, transform: [{ translateY: Math.round(size * 0.15) }] }}>
      {name ? <Icon name={name} size={size} color={color ?? colors.muted} /> : <Glyph emoji={emoji} size={size} color={color ?? colors.muted} />}
    </View>
  );
}
