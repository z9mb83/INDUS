import type { FurnitureKind, RoomType } from '../schema';

/**
 * Decor and accessory catalog. Every entry is data: a plan symbol family (`shape`), a size, a tint,
 * the rooms it suits and how the decor agent places it. Adding an item is one line; no drawing code.
 */

export const CATEGORIES = ['Plants & pots', 'Vases & accents', 'Lighting', 'Rugs', 'Tables', 'Seating', 'Storage', 'Bath', 'Kitchen', 'Kids', 'Work', 'Fitness', 'Appliances', 'Outdoor'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Plan symbol families, drawn by DecorSymbol. */
export type Shape =
  | 'pot'
  | 'plant'
  | 'vase'
  | 'bowl'
  | 'rug'
  | 'rug_round'
  | 'lamp'
  | 'side_table'
  | 'round_table'
  | 'cabinet'
  | 'shelf'
  | 'chest'
  | 'bench'
  | 'stool'
  | 'ottoman'
  | 'beanbag'
  | 'basket'
  | 'screen'
  | 'aquarium'
  | 'piano'
  | 'console'
  | 'mirror'
  | 'crib'
  | 'swing'
  | 'birdbath'
  | 'umbrella'
  | 'lantern'
  | 'rack'
  | 'bin';

/**
 * corner: free room corner · wall: against a wall · under: beneath `anchor` (rugs) ·
 * on: on top of `anchor` · beside: next to `anchor` · yard: on the lawn.
 */
export type Spot = 'corner' | 'wall' | 'under' | 'on' | 'beside' | 'yard';
export type Place = RoomType | 'lawn';

export interface CatalogItem {
  id: string;
  name: string;
  category: Category;
  shape: Shape;
  w: number; // ft, along the wall for wall items
  h: number; // ft, depth
  tint: string;
  rooms: Place[];
  spot: Spot;
  anchor?: FurnitureKind[];
  /** 1 = placed first when it fits; 3 = only in roomy rooms. */
  priority: 1 | 2 | 3;
}

type Row = [id: string, name: string, category: Category, shape: Shape, w: number, h: number, tint: string, rooms: Place[], spot: Spot, priority: 1 | 2 | 3, anchor?: FurnitureKind[]];

const BED: Place[] = ['master_bedroom', 'bedroom'];
const LIVE: Place[] = ['living'];
const SOCIAL: Place[] = ['living', 'dining'];
const WET: Place[] = ['bathroom', 'toilet'];
const MOST: Place[] = ['living', 'dining', 'master_bedroom', 'bedroom', 'study', 'hallway'];

const BASE: Row[] = [
  // Plants & pots
  ['plant-monstera', 'Monstera in pot', 'Plants & pots', 'plant', 2, 2, '#bcd8a8', MOST, 'corner', 1],
  ['plant-areca', 'Areca palm', 'Plants & pots', 'plant', 2.2, 2.2, '#b5d39c', SOCIAL, 'corner', 2],
  ['plant-snake', 'Snake plant', 'Plants & pots', 'pot', 1.2, 1.2, '#a9c98f', [...MOST, 'pooja'], 'corner', 2],
  ['plant-fiddle', 'Fiddle-leaf fig', 'Plants & pots', 'plant', 2, 2, '#b2d19b', ['living', 'study'], 'corner', 2],
  ['plant-tulsi', 'Tulsi planter', 'Plants & pots', 'pot', 1.3, 1.3, '#a9c98f', ['pooja', 'lawn'], 'corner', 1],
  ['plant-fern-bath', 'Fern for humid rooms', 'Plants & pots', 'pot', 1, 1, '#a9c98f', WET, 'corner', 2],
  ['plant-herbs', 'Herb pot trio', 'Plants & pots', 'pot', 1, 1, '#a9c98f', ['kitchen'], 'on', 2, ['counter']],
  ['plant-succulent', 'Succulent bowl', 'Plants & pots', 'bowl', 0.8, 0.8, '#c4dcae', ['study', 'bedroom'], 'on', 3, ['desk']],
  ['plant-bonsai', 'Bonsai', 'Plants & pots', 'bowl', 0.9, 0.9, '#c4dcae', LIVE, 'on', 3, ['tv_unit']],
  // Vases & accents
  ['vase-table', 'Table vase with flowers', 'Vases & accents', 'vase', 0.8, 0.8, '#f1c6cf', ['dining'], 'on', 1, ['dining_table']],
  ['vase-floor', 'Tall floor vase', 'Vases & accents', 'vase', 1.2, 1.2, '#e9d8c4', ['living', 'hallway'], 'corner', 2],
  ['bowl-fruit', 'Fruit bowl', 'Vases & accents', 'bowl', 1, 1, '#f0d9a8', ['kitchen'], 'on', 3, ['counter']],
  ['bowl-coffee', 'Decor tray', 'Vases & accents', 'bowl', 1, 0.8, '#e6d2b8', LIVE, 'on', 1, ['coffee_table']],
  ['urli', 'Brass urli with flowers', 'Vases & accents', 'bowl', 1.4, 1.4, '#e8c77a', ['living', 'hallway', 'pooja'], 'corner', 3],
  ['mirror-floor', 'Floor mirror', 'Vases & accents', 'mirror', 2, 0.4, '#d8e4ea', BED, 'wall', 3],
  ['mirror-hall', 'Entry mirror', 'Vases & accents', 'mirror', 2.5, 0.3, '#d8e4ea', ['hallway'], 'wall', 2],
  ['screen-jaali', 'Jaali screen', 'Vases & accents', 'screen', 4, 0.6, '#e3cfae', ['living'], 'wall', 3],
  ['aquarium', 'Aquarium', 'Vases & accents', 'aquarium', 3, 1.2, '#cfe6ef', ['living'], 'wall', 3],
  // Lighting
  ['lamp-floor-arc', 'Arc floor lamp', 'Lighting', 'lamp', 1.3, 1.3, '#f4e3b0', LIVE, 'beside', 1, ['sofa3', 'sofa2']],
  ['lamp-floor', 'Floor lamp', 'Lighting', 'lamp', 1.1, 1.1, '#f4e3b0', ['living', 'master_bedroom', 'study'], 'corner', 2],
  ['lamp-bedside', 'Bedside lamp', 'Lighting', 'lamp', 0.7, 0.7, '#f4e3b0', BED, 'on', 1, ['nightstand']],
  ['lamp-desk', 'Desk lamp', 'Lighting', 'lamp', 0.6, 0.6, '#f4e3b0', ['study', 'bedroom', 'master_bedroom'], 'on', 1, ['desk']],
  ['diya-stand', 'Brass diya stand', 'Lighting', 'lantern', 0.9, 0.9, '#e8c77a', ['pooja'], 'corner', 1],
  // Rugs
  ['rug-living', 'Living-room rug', 'Rugs', 'rug', 6, 4.5, '#e7d6c6', LIVE, 'under', 1, ['coffee_table']],
  ['rug-dining', 'Dining rug', 'Rugs', 'rug', 0, 0, '#e4dccd', ['dining'], 'under', 2, ['dining_table']],
  ['rug-bed', 'Bedside rug', 'Rugs', 'rug', 0, 0, '#e9dccf', BED, 'under', 1, ['bed_king', 'bed_queen', 'bed_single']],
  ['rug-round', 'Round rug', 'Rugs', 'rug_round', 4, 4, '#ead9c8', ['study', 'hallway'], 'corner', 3],
  ['mat-bath', 'Bath mat', 'Rugs', 'rug', 2, 1.3, '#d9e6ea', WET, 'beside', 1, ['shower']],
  ['mat-pooja', 'Prayer mat', 'Rugs', 'rug', 2, 2, '#efd3a6', ['pooja'], 'beside', 1, ['pooja_unit']],
  ['runner-hall', 'Hall runner', 'Rugs', 'rug', 2.2, 6, '#e4d3c2', ['hallway'], 'wall', 2],
  // Tables
  ['side-table', 'Side table', 'Tables', 'side_table', 1.5, 1.5, '#e8dccb', LIVE, 'beside', 1, ['sofa3', 'sofa2', 'armchair']],
  ['nesting-tables', 'Nesting tables', 'Tables', 'side_table', 1.6, 1.4, '#e8dccb', LIVE, 'corner', 3],
  ['console-entry', 'Entry console', 'Tables', 'console', 3.5, 1.1, '#e6d6c0', ['hallway', 'living', 'dining'], 'wall', 2],
  ['tea-table', 'Round tea table', 'Tables', 'round_table', 2.5, 2.5, '#eadfce', ['master_bedroom', 'living'], 'corner', 3],
  ['bar-cart', 'Bar cart', 'Tables', 'side_table', 2.2, 1.4, '#e1d4c3', ['dining'], 'wall', 3],
  // Seating
  ['ottoman', 'Ottoman', 'Seating', 'ottoman', 1.6, 1.6, '#e2cdbb', ['living', 'master_bedroom'], 'corner', 3],
  ['bench-bed', 'Bed-end bench', 'Seating', 'bench', 4, 1.3, '#e3d2bf', ['master_bedroom'], 'beside', 2, ['bed_king', 'bed_queen']],
  ['pouf', 'Pouf', 'Seating', 'ottoman', 1.4, 1.4, '#e8c9b4', ['living', 'bedroom'], 'corner', 3],
  ['beanbag', 'Bean bag', 'Seating', 'beanbag', 2.6, 2.6, '#d4c7e6', ['bedroom', 'study'], 'corner', 3],
  ['stool-shoe', 'Shoe stool', 'Seating', 'stool', 1.2, 1.2, '#e3d2bf', ['hallway'], 'corner', 3],
  ['swing-indoor', 'Jhula swing', 'Seating', 'swing', 4, 2.2, '#e8d5b5', ['living'], 'wall', 3],
  // Storage
  ['bookcase-low', 'Low bookcase', 'Storage', 'shelf', 3, 1.1, '#e6d6c0', ['living', 'study', 'bedroom'], 'wall', 2],
  ['shoe-rack', 'Shoe rack', 'Storage', 'cabinet', 3, 1.2, '#e6d6c0', ['hallway', 'living'], 'wall', 1],
  ['chest-drawers', 'Chest of drawers', 'Storage', 'chest', 3, 1.6, '#e6d6c0', BED, 'wall', 2],
  ['dresser', 'Dresser with mirror', 'Storage', 'console', 3.5, 1.5, '#e6d6c0', ['master_bedroom'], 'wall', 2],
  ['crockery', 'Crockery unit', 'Storage', 'cabinet', 4, 1.5, '#e6d6c0', ['dining'], 'wall', 1],
  ['sideboard', 'Sideboard', 'Storage', 'cabinet', 5, 1.5, '#e1d0ba', ['dining', 'living'], 'wall', 3],
  ['storage-baskets', 'Storage baskets', 'Storage', 'basket', 1.4, 1.4, '#e3cfae', ['bedroom', 'utility', 'store'], 'corner', 3],
  ['store-racks', 'Steel racks', 'Storage', 'rack', 3, 1.5, '#dfe2e6', ['store'], 'wall', 1],
  ['pantry', 'Pantry cabinet', 'Storage', 'cabinet', 2, 2, '#e6d6c0', ['kitchen'], 'corner', 3],
  // Bath
  ['bath-cabinet', 'Vanity cabinet', 'Bath', 'cabinet', 2, 1.3, '#e3eaee', ['bathroom'], 'wall', 3],
  ['laundry-basket', 'Laundry basket', 'Bath', 'basket', 1.2, 1.2, '#e3cfae', WET, 'corner', 2],
  ['towel-rack', 'Towel rack', 'Bath', 'rack', 2, 0.5, '#dfe2e6', WET, 'wall', 2],
  ['bin-bath', 'Bin', 'Bath', 'bin', 0.7, 0.7, '#dfe2e6', WET, 'corner', 3],
  // Kitchen
  ['bin-kitchen', 'Kitchen bin', 'Kitchen', 'bin', 1, 1, '#dfe2e6', ['kitchen'], 'corner', 1],
  ['water-purifier', 'Water purifier', 'Kitchen', 'cabinet', 1.2, 0.8, '#dfe8ee', ['kitchen', 'dining'], 'wall', 2],
  ['breakfast-stool', 'Breakfast stool', 'Kitchen', 'stool', 1.3, 1.3, '#e3d2bf', ['kitchen'], 'corner', 3],
  ['drying-rack', 'Clothes drying rack', 'Kitchen', 'rack', 4, 1.8, '#dfe2e6', ['utility'], 'wall', 1],
  // Kids
  ['crib', 'Baby crib', 'Kids', 'crib', 4.2, 2.4, '#efe0d0', ['bedroom'], 'wall', 3],
  ['toy-chest', 'Toy chest', 'Kids', 'chest', 2.5, 1.5, '#f0d7c2', ['bedroom'], 'wall', 3],
  ['play-mat', 'Play mat', 'Kids', 'rug_round', 4, 4, '#d9e7d1', ['bedroom'], 'corner', 3],
  // Work
  ['filing-cabinet', 'Filing cabinet', 'Work', 'cabinet', 1.5, 2, '#dfe2e6', ['study'], 'corner', 2],
  ['printer-stand', 'Printer stand', 'Work', 'side_table', 1.6, 1.4, '#e1d4c3', ['study'], 'corner', 3],
  ['reading-chair', 'Reading chair', 'Work', 'ottoman', 2.4, 2.4, '#e2cdbb', ['study', 'master_bedroom'], 'corner', 2],
  ['piano', 'Upright piano', 'Work', 'piano', 5, 2, '#d9d2c8', ['living'], 'wall', 3],
  // Outdoor
  ['garden-bench', 'Garden bench', 'Outdoor', 'bench', 4.5, 1.6, '#e3d2bf', ['lawn'], 'yard', 1],
  ['bird-bath', 'Bird bath', 'Outdoor', 'birdbath', 2, 2, '#d6e6ee', ['lawn'], 'yard', 2],
  ['garden-swing', 'Garden swing', 'Outdoor', 'swing', 5, 3, '#e8d5b5', ['lawn'], 'yard', 2],
  ['patio-set', 'Patio table set', 'Outdoor', 'umbrella', 5, 5, '#f1dcb8', ['lawn'], 'yard', 3],
  ['lantern-garden', 'Garden lantern', 'Outdoor', 'lantern', 1, 1, '#f4e3b0', ['lawn'], 'yard', 1],
  ['tulsi-vrindavan', 'Tulsi vrindavan', 'Outdoor', 'pot', 2, 2, '#e8c9b4', ['lawn'], 'yard', 2],
];

/** Material and size variants: the same symbol family in other finishes, so the catalog has real choice. */
const POT_VARIANTS: [string, string][] = [
  ['terracotta', '#e8c9b4'],
  ['ceramic white', '#eef0ef'],
  ['glazed blue', '#c9dbea'],
  ['stone', '#dcd8d0'],
  ['brass', '#ecd59c'],
  ['cane', '#e6d4b0'],
];
const POT_SIZES: [string, number][] = [
  ['small', 1],
  ['medium', 1.5],
  ['large', 2.2],
];
const PLANTS: [string, Place[]][] = [
  ['Money plant', MOST],
  ['Peace lily', ['living', 'bedroom', 'master_bedroom', 'study']],
  ['Rubber plant', ['living', 'dining']],
  ['Jade plant', ['study', 'living']],
  ['Aloe vera', ['kitchen', 'utility']],
  ['ZZ plant', ['hallway', 'bedroom', 'study']],
];

function variants(): Row[] {
  const out: Row[] = [];
  for (const [mat, tint] of POT_VARIANTS)
    for (const [size, d] of POT_SIZES)
      out.push([`pot-${mat.replace(/\s+/g, '-')}-${size}`, `${size[0].toUpperCase()}${size.slice(1)} ${mat} pot`, 'Plants & pots', 'pot', d, d, tint, d >= 2 ? ['living', 'dining', 'hallway', 'lawn'] : MOST, d >= 2 ? 'corner' : 'corner', 3]);
  for (const [plant, rooms] of PLANTS) out.push([`plant-${plant.toLowerCase().replace(/\s+/g, '-')}`, plant, 'Plants & pots', 'pot', 1.4, 1.4, '#b5d39c', rooms, 'corner', 3]);
  for (const [mat, tint] of POT_VARIANTS.slice(0, 4)) out.push([`vase-${mat.replace(/\s+/g, '-')}`, `${mat[0].toUpperCase()}${mat.slice(1)} vase`, 'Vases & accents', 'vase', 1, 1, tint, ['living', 'hallway', 'master_bedroom'], 'corner', 3]);
  for (const [name, tint] of [
    ['Jute', '#e6d4b0'],
    ['Dhurrie', '#e8cfc0'],
    ['Wool', '#e4dccd'],
    ['Kilim', '#ecc7b0'],
  ] as const)
    out.push([`rug-${name.toLowerCase()}`, `${name} rug`, 'Rugs', 'rug', 5, 3.5, tint, ['living', 'bedroom', 'master_bedroom', 'study'], 'corner', 3]);
  return out;
}

/** The wider range: more pieces for every room, so the agents have real choice. */
const MORE: Row[] = [
  // Plants & pots
  ['plant-bird-of-paradise', 'Bird of paradise', 'Plants & pots', 'plant', 2.4, 2.4, '#b2d19b', ['living', 'dining'], 'corner', 3],
  ['plant-croton', 'Croton', 'Plants & pots', 'pot', 1.4, 1.4, '#d9c48f', ['living', 'hallway', 'dining'], 'corner', 3],
  ['plant-calathea', 'Calathea', 'Plants & pots', 'pot', 1.3, 1.3, '#a9c98f', ['bedroom', 'master_bedroom', 'study'], 'corner', 3],
  ['plant-lucky-bamboo', 'Lucky bamboo', 'Plants & pots', 'bowl', 0.8, 0.8, '#c4dcae', ['living', 'study'], 'on', 3, ['tv_unit', 'desk']],
  ['plant-orchid', 'Orchid', 'Plants & pots', 'bowl', 0.7, 0.7, '#e9cde3', BED, 'on', 3, ['nightstand']],
  ['plant-mint', 'Mint and coriander tray', 'Plants & pots', 'pot', 1.2, 0.8, '#a9c98f', ['kitchen'], 'on', 3, ['sink_kitchen']],
  ['plant-pothos', 'Pothos on a stand', 'Plants & pots', 'plant', 1.4, 1.4, '#b5d39c', ['living', 'study', 'hallway'], 'corner', 3],
  ['plant-palm-bath', 'Small palm', 'Plants & pots', 'pot', 1.1, 1.1, '#b5d39c', ['bathroom'], 'corner', 3],
  // Vases & accents
  ['sculpture-floor', 'Floor sculpture', 'Vases & accents', 'vase', 1.3, 1.3, '#d9cfc2', ['living', 'hallway'], 'corner', 3],
  ['candle-tray', 'Candle tray', 'Vases & accents', 'bowl', 1, 0.8, '#efe2c6', ['living', 'master_bedroom'], 'on', 3, ['coffee_table', 'nightstand']],
  ['brass-bell', 'Brass bell and lamp set', 'Vases & accents', 'bowl', 0.9, 0.9, '#e8c77a', ['pooja'], 'on', 2, ['pooja_unit']],
  ['kalash', 'Brass kalash', 'Vases & accents', 'vase', 0.9, 0.9, '#e8c77a', ['pooja', 'hallway'], 'corner', 2],
  ['globe', 'Desk globe', 'Vases & accents', 'bowl', 0.8, 0.8, '#c9dbea', ['study', 'bedroom'], 'on', 3, ['desk']],
  ['clock-floor', 'Grandfather clock', 'Vases & accents', 'cabinet', 1.8, 1.2, '#cdb08e', ['hallway', 'living'], 'wall', 3],
  ['mirror-round', 'Round wall mirror', 'Vases & accents', 'mirror', 2.2, 0.3, '#d8e4ea', ['bedroom', 'living', 'dining'], 'wall', 3],
  ['photo-ledge', 'Photo ledge', 'Vases & accents', 'shelf', 3.5, 0.6, '#e6d6c0', ['living', 'hallway', 'master_bedroom'], 'wall', 3],
  ['screen-cane', 'Cane room divider', 'Vases & accents', 'screen', 4, 0.6, '#e6d4b0', ['master_bedroom', 'study'], 'wall', 3],
  ['bowl-pebbles', 'Pebble bowl', 'Vases & accents', 'bowl', 1, 1, '#dcd8d0', ['hallway', 'living'], 'corner', 3],
  // Lighting
  ['lamp-tripod', 'Tripod floor lamp', 'Lighting', 'lamp', 1.4, 1.4, '#f4e3b0', ['living', 'master_bedroom'], 'corner', 2],
  ['lamp-paper', 'Paper lantern lamp', 'Lighting', 'lamp', 1.2, 1.2, '#f7eed2', ['bedroom', 'study'], 'corner', 3],
  ['lamp-reading', 'Reading lamp', 'Lighting', 'lamp', 1, 1, '#f4e3b0', ['living', 'master_bedroom', 'study'], 'beside', 2, ['armchair']],
  ['lantern-floor', 'Floor lantern', 'Lighting', 'lantern', 1.1, 1.1, '#e9d6a8', ['hallway', 'dining'], 'corner', 3],
  ['lamp-night', 'Night light', 'Lighting', 'lamp', 0.5, 0.5, '#f7eed2', ['bedroom'], 'on', 2, ['nightstand']],
  ['lamp-mushroom', 'Mushroom table lamp', 'Lighting', 'lamp', 0.7, 0.7, '#f4e3b0', ['living'], 'on', 3, ['tv_unit']],
  // Rugs
  ['rug-kitchen-runner', 'Kitchen runner', 'Rugs', 'rug', 5, 2, '#e4d3c2', ['kitchen'], 'wall', 3],
  ['rug-shaggy', 'Shaggy rug', 'Rugs', 'rug', 5, 3.5, '#efe6da', ['bedroom', 'master_bedroom'], 'corner', 3],
  ['doormat', 'Doormat', 'Rugs', 'rug', 2.5, 1.6, '#d9c7a8', ['hallway'], 'corner', 1],
  ['rug-study', 'Desk rug', 'Rugs', 'rug', 0, 0, '#e4dccd', ['study'], 'under', 2, ['desk']],
  ['rangoli-mat', 'Rangoli mat', 'Rugs', 'rug_round', 3, 3, '#f0c9a8', ['hallway', 'pooja'], 'corner', 3],
  // Tables
  ['c-table', 'C-shaped sofa table', 'Tables', 'side_table', 1.4, 1.2, '#e1d4c3', ['living'], 'beside', 2, ['sofa3', 'sofa2']],
  ['drum-table', 'Drum table', 'Tables', 'round_table', 2, 2, '#e3d2bf', ['living', 'master_bedroom'], 'corner', 3],
  ['kids-table', 'Kids table', 'Tables', 'round_table', 2.4, 2.4, '#f0d7c2', ['bedroom'], 'corner', 3],
  ['serving-trolley', 'Serving trolley', 'Tables', 'side_table', 2.4, 1.4, '#dfe2e6', ['dining', 'kitchen'], 'wall', 3],
  ['plant-stand', 'Plant stand', 'Tables', 'side_table', 1.2, 1.2, '#e6d4b0', ['living', 'hallway', 'study'], 'corner', 3],
  ['phone-table', 'Telephone table', 'Tables', 'side_table', 1.5, 1.2, '#e6d6c0', ['hallway'], 'corner', 3],
  ['laptop-table', 'Laptop side table', 'Tables', 'side_table', 1.6, 1.2, '#e1d4c3', ['bedroom', 'master_bedroom'], 'corner', 3],
  // Seating
  ['rocking-chair', 'Rocking chair', 'Seating', 'ottoman', 2.6, 2.6, '#d9c3a6', ['living', 'master_bedroom'], 'corner', 3],
  ['diwan', 'Diwan', 'Seating', 'bench', 6, 2.6, '#e2cdbb', ['living'], 'wall', 3],
  ['floor-cushions', 'Floor cushions', 'Seating', 'ottoman', 2, 2, '#e8c9b4', ['living', 'study'], 'corner', 3],
  ['window-seat', 'Window seat', 'Seating', 'bench', 4, 1.6, '#e3d2bf', ['bedroom', 'master_bedroom', 'study'], 'wall', 3],
  ['bench-entry', 'Entry bench', 'Seating', 'bench', 3.5, 1.3, '#e3d2bf', ['hallway'], 'wall', 2],
  ['chaise', 'Chaise lounge', 'Seating', 'bench', 5, 2.2, '#dcc6b0', ['master_bedroom', 'living'], 'wall', 3],
  ['kids-chair', 'Kids chair', 'Seating', 'stool', 1.2, 1.2, '#f0d7c2', ['bedroom'], 'corner', 3],
  ['gaming-chair', 'Gaming chair', 'Seating', 'ottoman', 2.2, 2.2, '#c9c3d6', ['study', 'bedroom'], 'corner', 3],
  // Storage
  ['bookcase-tall', 'Tall bookcase', 'Storage', 'shelf', 3, 1.2, '#e1d0ba', ['study', 'living'], 'wall', 2],
  ['cube-shelf', 'Cube shelf', 'Storage', 'shelf', 3, 1.2, '#eee5d8', ['bedroom', 'study'], 'wall', 3],
  ['trunk', 'Storage trunk', 'Storage', 'chest', 3, 1.6, '#cdb08e', ['master_bedroom', 'hallway'], 'corner', 3],
  ['wine-rack', 'Bottle rack', 'Storage', 'rack', 2, 1, '#dfe2e6', ['dining'], 'wall', 3],
  ['linen-cabinet', 'Linen cabinet', 'Storage', 'cabinet', 2.5, 1.6, '#e6d6c0', ['hallway', 'master_bedroom'], 'wall', 3],
  ['magazine-rack', 'Magazine basket', 'Storage', 'basket', 1.2, 1, '#e3cfae', ['living', 'study'], 'corner', 3],
  ['utility-cabinet', 'Utility cabinet', 'Storage', 'cabinet', 3, 1.6, '#e6e4dc', ['utility'], 'wall', 2],
  ['store-bins', 'Storage bins', 'Storage', 'bin', 1.5, 1.5, '#dfe2e6', ['store', 'utility'], 'corner', 2],
  ['umbrella-stand', 'Umbrella stand', 'Storage', 'bin', 0.9, 0.9, '#dfe2e6', ['hallway'], 'corner', 2],
  ['pooja-shelf', 'Pooja wall shelf', 'Storage', 'shelf', 2.5, 0.8, '#e8c77a', ['pooja'], 'wall', 3],
  ['spice-rack', 'Spice rack', 'Storage', 'rack', 2, 0.6, '#dfe2e6', ['kitchen'], 'wall', 3],
  ['broom-cabinet', 'Broom cupboard', 'Storage', 'cabinet', 1.6, 1.4, '#e6e4dc', ['utility', 'store'], 'corner', 3],
  // Bath
  ['bath-stool', 'Bath stool', 'Bath', 'stool', 1, 1, '#d9e6ea', WET, 'corner', 3],
  ['bath-shelf', 'Corner bath shelf', 'Bath', 'rack', 1.6, 0.6, '#dfe2e6', ['bathroom'], 'wall', 3],
  ['bucket-set', 'Bucket and mug', 'Bath', 'bin', 1.2, 1.2, '#c9dbea', WET, 'corner', 3],
  ['soap-tray', 'Soap and toiletry tray', 'Bath', 'bowl', 0.8, 0.6, '#eef0ef', WET, 'on', 2, ['basin']],
  ['towel-ladder', 'Towel ladder', 'Bath', 'rack', 1.8, 0.6, '#d9c3a6', ['bathroom'], 'wall', 3],
  // Kitchen
  ['microwave-stand', 'Microwave stand', 'Kitchen', 'cabinet', 2, 1.4, '#e6d6c0', ['kitchen'], 'wall', 3],
  ['grain-bins', 'Grain bins', 'Kitchen', 'bin', 1.6, 1.2, '#e6d4b0', ['kitchen', 'store'], 'corner', 2],
  ['dish-rack', 'Dish rack', 'Kitchen', 'rack', 1.6, 1, '#dfe2e6', ['kitchen'], 'on', 2, ['counter']],
  ['kitchen-trolley', 'Kitchen trolley', 'Kitchen', 'side_table', 1.8, 1.4, '#dfe2e6', ['kitchen'], 'corner', 3],
  ['tea-tray', 'Tea tray', 'Kitchen', 'bowl', 1.2, 0.9, '#e6d2b8', ['dining'], 'on', 3, ['dining_table']],
  ['water-pot', 'Clay water pot', 'Kitchen', 'pot', 1.2, 1.2, '#d9a888', ['kitchen', 'dining'], 'corner', 3],
  // Kids
  ['rocking-horse', 'Rocking horse', 'Kids', 'stool', 2.4, 1.2, '#f0d7c2', ['bedroom'], 'corner', 3],
  ['kids-bookshelf', 'Kids bookshelf', 'Kids', 'shelf', 2.5, 1, '#f3e1c9', ['bedroom'], 'wall', 3],
  ['toy-basket', 'Toy basket', 'Kids', 'basket', 1.4, 1.4, '#f0d7c2', ['bedroom', 'living'], 'corner', 3],
  ['easel', 'Drawing easel', 'Kids', 'screen', 2, 1, '#efe0d0', ['bedroom', 'study'], 'corner', 3],
  ['kids-beanbag', 'Kids bean bag', 'Kids', 'beanbag', 2, 2, '#f2c9c0', ['bedroom'], 'corner', 3],
  ['cradle', 'Wooden cradle', 'Kids', 'crib', 3.5, 2, '#e8d5b5', ['master_bedroom'], 'wall', 3],
  // Work
  ['whiteboard', 'Whiteboard', 'Work', 'screen', 4, 0.5, '#eef0ef', ['study'], 'wall', 3],
  ['drafting-table', 'Drafting table', 'Work', 'side_table', 3, 2, '#e1d4c3', ['study'], 'wall', 3],
  ['sewing-table', 'Sewing table', 'Work', 'side_table', 2.8, 1.6, '#e6d6c0', ['bedroom', 'utility'], 'wall', 3],
  ['guitar-stand', 'Guitar on a stand', 'Work', 'stool', 1.2, 1, '#cdb08e', ['living', 'bedroom', 'study'], 'corner', 3],
  ['tabla', 'Tabla set', 'Work', 'bowl', 1.4, 1, '#cdb08e', ['living', 'study'], 'corner', 3],
  ['keyboard-stand', 'Keyboard on a stand', 'Work', 'piano', 4, 1.3, '#d9d2c8', ['study', 'bedroom'], 'wall', 3],
  ['monitor-stand', 'Second screen stand', 'Work', 'console', 2, 0.8, '#dfe2e6', ['study'], 'on', 3, ['desk']],
  // Fitness
  ['treadmill', 'Treadmill', 'Fitness', 'bench', 6, 2.6, '#cfd3d8', ['study', 'living'], 'wall', 3],
  ['exercise-bike', 'Exercise bike', 'Fitness', 'stool', 3.5, 1.8, '#cfd3d8', ['study', 'bedroom'], 'corner', 3],
  ['yoga-mat', 'Yoga mat', 'Fitness', 'rug', 6, 2.2, '#c9dbd1', ['study', 'master_bedroom', 'living'], 'wall', 3],
  ['dumbbell-rack', 'Dumbbell rack', 'Fitness', 'rack', 2.5, 1.2, '#b9bec5', ['study', 'utility'], 'wall', 3],
  ['gym-ball', 'Exercise ball', 'Fitness', 'beanbag', 2, 2, '#c9dbea', ['study', 'bedroom'], 'corner', 3],
  // Appliances
  ['air-purifier', 'Air purifier', 'Appliances', 'bin', 1, 1, '#eef0ef', ['bedroom', 'master_bedroom', 'living'], 'corner', 3],
  ['tower-fan', 'Tower fan', 'Appliances', 'bin', 0.9, 0.9, '#e4e6e8', ['bedroom', 'study'], 'corner', 3],
  ['air-cooler', 'Air cooler', 'Appliances', 'cabinet', 1.8, 1.4, '#e4e6e8', ['living', 'master_bedroom'], 'corner', 3],
  ['inverter', 'Inverter and battery', 'Appliances', 'cabinet', 1.6, 1, '#cfd3d8', ['utility', 'store'], 'corner', 2],
  ['speaker-floor', 'Floor speaker', 'Appliances', 'cabinet', 0.9, 0.9, '#5a4a3e', ['living'], 'beside', 3, ['tv_unit']],
  ['vacuum-dock', 'Robot vacuum dock', 'Appliances', 'bin', 1.1, 1, '#d6d8d8', ['hallway', 'living'], 'corner', 3],
  ['dryer', 'Clothes dryer', 'Appliances', 'cabinet', 2, 2, '#e4e6e8', ['utility'], 'corner', 3],
  ['dishwasher', 'Dishwasher', 'Appliances', 'cabinet', 2, 2, '#d6d8d8', ['kitchen', 'utility'], 'corner', 3],
  // Outdoor
  ['hammock', 'Hammock', 'Outdoor', 'swing', 7, 3, '#e8d5b5', ['lawn'], 'yard', 3],
  ['fountain', 'Small fountain', 'Outdoor', 'birdbath', 3, 3, '#d6e6ee', ['lawn'], 'yard', 3],
  ['sun-lounger', 'Sun lounger', 'Outdoor', 'bench', 6, 2.2, '#e3d2bf', ['lawn'], 'yard', 3],
  ['kids-slide', 'Kids slide', 'Outdoor', 'bench', 5, 2, '#f0c9a8', ['lawn'], 'yard', 3],
  ['clothes-line', 'Clothes line', 'Outdoor', 'rack', 6, 1, '#dfe2e6', ['lawn'], 'yard', 3],
  ['compost-bin', 'Compost bin', 'Outdoor', 'bin', 2, 2, '#9fb487', ['lawn'], 'yard', 3],
  ['stone-lamp', 'Stone lantern', 'Outdoor', 'lantern', 1.2, 1.2, '#dcd8d0', ['lawn'], 'yard', 2],
  ['planter-hibiscus', 'Hibiscus planter', 'Outdoor', 'pot', 2, 2, '#e9a8a0', ['lawn'], 'yard', 2],
  ['planter-jasmine', 'Jasmine planter', 'Outdoor', 'pot', 2, 2, '#f1efe6', ['lawn'], 'yard', 3],
  ['planter-bougainvillea', 'Bougainvillea planter', 'Outdoor', 'pot', 2.2, 2.2, '#e7a3c7', ['lawn'], 'yard', 3],
  ['garden-chairs', 'Garden chairs pair', 'Outdoor', 'bench', 4, 2, '#e3d2bf', ['lawn'], 'yard', 3],
];

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const WOODS: [string, string][] = [
  ['walnut', '#cdb08e'],
  ['teak', '#d9bf98'],
  ['oak', '#e6d6c0'],
  ['white', '#eeebe5'],
];
const FABRICS: [string, string][] = [
  ['rust', '#e2b49a'],
  ['olive', '#c9cfa6'],
  ['indigo', '#bcc6dc'],
  ['mustard', '#ecd59c'],
  ['blush', '#efcfcf'],
  ['grey', '#d6d6d6'],
];
const MORE_PLANTS: [string, Place[]][] = [
  ['Areca palm, small', ['bedroom', 'study', 'hallway']],
  ['Spider plant', ['kitchen', 'bedroom', 'study']],
  ['Boston fern', ['bathroom', 'living']],
  ['Dracaena', ['living', 'hallway', 'master_bedroom']],
  ['Philodendron', ['living', 'study', 'bedroom']],
  ['Anthurium', ['living', 'dining']],
  ['Chinese evergreen', ['bedroom', 'hallway']],
  ['Parlour palm', ['dining', 'master_bedroom']],
  ['Ponytail palm', ['study', 'living']],
  ['Cactus trio', ['study', 'bedroom']],
  ['Curry leaf plant', ['kitchen', 'utility']],
  ['Lemon tree in pot', ['dining', 'living']],
];

/** Finishes, colours and sizes of the everyday pieces. */
function moreVariants(): Row[] {
  const out: Row[] = [];
  for (const [wood, tint] of WOODS) {
    out.push([`side-table-${wood}`, `${cap(wood)} side table`, 'Tables', 'side_table', 1.5, 1.5, tint, ['living', 'bedroom', 'master_bedroom'], 'corner', 3]);
    out.push([`bookcase-${wood}`, `${cap(wood)} bookcase`, 'Storage', 'shelf', 3, 1.1, tint, ['living', 'study', 'bedroom'], 'wall', 3]);
    out.push([`chest-${wood}`, `${cap(wood)} chest of drawers`, 'Storage', 'chest', 3, 1.6, tint, ['bedroom', 'master_bedroom', 'hallway'], 'wall', 3]);
    out.push([`console-${wood}`, `${cap(wood)} console table`, 'Tables', 'console', 3.5, 1.1, tint, ['hallway', 'living', 'dining'], 'wall', 3]);
  }
  for (const [colour, tint] of FABRICS) {
    out.push([`pouf-${colour}`, `${cap(colour)} pouf`, 'Seating', 'ottoman', 1.4, 1.4, tint, ['living', 'bedroom', 'master_bedroom'], 'corner', 3]);
    out.push([`accent-chair-${colour}`, `${cap(colour)} accent chair`, 'Seating', 'ottoman', 2.4, 2.4, tint, ['living', 'master_bedroom', 'study'], 'corner', 3]);
    out.push([`cushion-${colour}`, `${cap(colour)} floor cushion`, 'Seating', 'ottoman', 1.6, 1.6, tint, ['living', 'study', 'pooja'], 'corner', 3]);
  }
  for (const [finish, tint] of [
    ['brass', '#ecd59c'],
    ['black metal', '#d0cdc8'],
    ['rattan', '#e6d4b0'],
    ['linen', '#f4ead6'],
  ] as const)
    out.push([`lamp-floor-${slug(finish)}`, `${cap(finish)} floor lamp`, 'Lighting', 'lamp', 1.1, 1.1, tint, ['living', 'master_bedroom', 'study', 'bedroom'], 'corner', 3]);
  for (const [name, tint] of [
    ['Jute', '#e6d4b0'],
    ['Dhurrie', '#e8cfc0'],
    ['Wool', '#e4dccd'],
    ['Kilim', '#ecc7b0'],
  ] as const) {
    out.push([`rug-${name.toLowerCase()}-small`, `Small ${name.toLowerCase()} rug`, 'Rugs', 'rug', 3, 2, tint, ['bedroom', 'study', 'hallway', 'pooja'], 'corner', 3]);
    out.push([`rug-${name.toLowerCase()}-large`, `Large ${name.toLowerCase()} rug`, 'Rugs', 'rug', 8, 5, tint, ['living', 'master_bedroom'], 'corner', 3]);
  }
  for (const [weave, tint] of [
    ['seagrass', '#e3d6b0'],
    ['cane', '#e6d4b0'],
    ['cotton rope', '#f1ece2'],
    ['bamboo', '#dcc89a'],
  ] as const)
    out.push([`basket-${slug(weave)}`, `${cap(weave)} basket`, 'Storage', 'basket', 1.3, 1.3, tint, ['living', 'bedroom', 'master_bedroom', 'utility'], 'corner', 3]);
  for (const [mat, tint] of POT_VARIANTS.slice(4)) out.push([`vase-${slug(mat)}`, `${cap(mat)} vase`, 'Vases & accents', 'vase', 1, 1, tint, ['living', 'hallway', 'master_bedroom'], 'corner', 3]);
  for (const [frame, tint] of [
    ['gold frame', '#e8d6a8'],
    ['wooden frame', '#d9bf98'],
    ['arched', '#d8e4ea'],
  ] as const)
    out.push([`mirror-${slug(frame)}`, `${cap(frame)} mirror`, 'Vases & accents', 'mirror', 2.2, 0.3, tint, ['bedroom', 'master_bedroom', 'hallway'], 'wall', 3]);
  for (const [kind, tint] of [
    ['brass', '#e8c77a'],
    ['moroccan', '#e9cba3'],
    ['bamboo', '#e6d4b0'],
  ] as const)
    out.push([`lantern-${kind}`, `${cap(kind)} lantern`, 'Lighting', 'lantern', 0.9, 0.9, tint, ['living', 'hallway', 'dining', 'pooja'], 'corner', 3]);
  for (const [mat, tint] of POT_VARIANTS.slice(0, 4)) out.push([`planter-${slug(mat)}`, `Large ${mat} garden planter`, 'Outdoor', 'pot', 2.4, 2.4, tint, ['lawn'], 'yard', 3]);
  for (const [plant, rooms] of MORE_PLANTS) out.push([`plant-${slug(plant)}`, plant, 'Plants & pots', 'pot', 1.4, 1.4, '#b5d39c', rooms, 'corner', 3]);
  return out;
}

export const CATALOG: CatalogItem[] = [...BASE, ...variants(), ...MORE, ...moreVariants()].map(([id, name, category, shape, w, h, tint, rooms, spot, priority, anchor]) => ({ id, name, category, shape, w, h, tint, rooms, spot, priority, anchor }));

export const CATALOG_BY_ID = new Map(CATALOG.map((c) => [c.id, c]));
