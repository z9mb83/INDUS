import type { FurnitureKind, RoomType } from '../schema';

/**
 * Decor and accessory catalog. Every entry is data: a plan symbol family (`shape`), a size, a tint,
 * the rooms it suits and how the decor agent places it. Adding an item is one line; no drawing code.
 */

export const CATEGORIES = ['Plants & pots', 'Vases & accents', 'Lighting', 'Rugs', 'Tables', 'Seating', 'Storage', 'Bath', 'Kitchen', 'Kids', 'Work', 'Outdoor'] as const;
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

export const CATALOG: CatalogItem[] = [...BASE, ...variants()].map(([id, name, category, shape, w, h, tint, rooms, spot, priority, anchor]) => ({ id, name, category, shape, w, h, tint, rooms, spot, priority, anchor }));

export const CATALOG_BY_ID = new Map(CATALOG.map((c) => [c.id, c]));
