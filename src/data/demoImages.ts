/**
 * Central registry of bundled demo / showcase images (optimized WebP).
 * Every tool, the homepage and sample modals import from here so that
 * no screen depends on external hot-linked URLs that can break.
 */

// Core render modes
import modeArchitecture from '../assets/images/mode_architecture_1794987577559.webp';
import modeInterior from '../assets/images/mode_interior_1794987578425.webp';
import modeUrban from '../assets/images/mode_urban_1794987578552.webp';
import modeLandscape from '../assets/images/mode_landscape_1794987579660.webp';
import floorplanIso from '../assets/images/floorplan_iso_1794989299592.webp';
import renovationFacade from '../assets/images/renovation_facade_1794989362282.webp';

// Showcase renders
import villaTwilight from '../assets/images/demo_villa_twilight.webp';
import penthouseInterior from '../assets/images/demo_penthouse_interior.webp';
import culturalFacade from '../assets/images/demo_cultural_facade.webp';
import nordicResidence from '../assets/images/demo_nordic_residence.webp';
import mediterraneanVilla from '../assets/images/demo_mediterranean_villa.webp';
import cliffsideVilla from '../assets/images/demo_cliffside_villa.webp';
import kitchenModern from '../assets/images/demo_kitchen_modern.webp';
import urbanMasterplan from '../assets/images/demo_urban_masterplan.webp';

// Inputs / "before" states used in samples and before-after sliders
import renoFacadeBefore from '../assets/images/demo_reno_facade_before.webp';
import renoLivingBefore from '../assets/images/demo_reno_living_before.webp';
import renoYardBefore from '../assets/images/demo_reno_yard_before.webp';
import villaSketch from '../assets/images/demo_villa_sketch.webp';
import floorplan2d from '../assets/images/demo_floorplan_2d.webp';
import landscapePlan2d from '../assets/images/demo_landscape_plan_2d.webp';

// Deliverables of extended tools
import elevationDrawing from '../assets/images/demo_elevation_drawing.webp';
import realEstatePoster from '../assets/images/demo_realestate_poster.webp';

export const DEMO_IMAGES = {
  modeArchitecture,
  modeInterior,
  modeUrban,
  modeLandscape,
  floorplanIso,
  renovationFacade,

  villaTwilight,
  penthouseInterior,
  culturalFacade,
  nordicResidence,
  mediterraneanVilla,
  cliffsideVilla,
  kitchenModern,
  urbanMasterplan,

  renoFacadeBefore,
  renoLivingBefore,
  renoYardBefore,
  villaSketch,
  floorplan2d,
  landscapePlan2d,

  elevationDrawing,
  realEstatePoster,
} as const;

export type DemoImageKey = keyof typeof DEMO_IMAGES;
