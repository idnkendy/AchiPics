/**
 * Central registry of bundled demo / showcase images (optimized JPEG).
 * Every tool, the homepage and sample modals import from here so that
 * no screen depends on external hot-linked URLs that can break.
 */

// Core render modes
import modeArchitecture from '../assets/images/mode_architecture_1794987577559.jpg';
import modeInterior from '../assets/images/mode_interior_1794987578425.jpg';
import modeUrban from '../assets/images/mode_urban_1794987578552.jpg';
import modeLandscape from '../assets/images/mode_landscape_1794987579660.jpg';
import floorplanIso from '../assets/images/floorplan_iso_1794989299592.jpg';
import renovationFacade from '../assets/images/renovation_facade_1794989362282.jpg';

// Showcase renders
import villaTwilight from '../assets/images/demo_villa_twilight.jpg';
import penthouseInterior from '../assets/images/demo_penthouse_interior.jpg';
import culturalFacade from '../assets/images/demo_cultural_facade.jpg';
import nordicResidence from '../assets/images/demo_nordic_residence.jpg';
import mediterraneanVilla from '../assets/images/demo_mediterranean_villa.jpg';
import cliffsideVilla from '../assets/images/demo_cliffside_villa.jpg';
import kitchenModern from '../assets/images/demo_kitchen_modern.jpg';
import urbanMasterplan from '../assets/images/demo_urban_masterplan.jpg';

// Inputs / "before" states used in samples and before-after sliders
import renoFacadeBefore from '../assets/images/demo_reno_facade_before.jpg';
import renoLivingBefore from '../assets/images/demo_reno_living_before.jpg';
import renoYardBefore from '../assets/images/demo_reno_yard_before.jpg';
import villaSketch from '../assets/images/demo_villa_sketch.jpg';
import floorplan2d from '../assets/images/demo_floorplan_2d.jpg';
import landscapePlan2d from '../assets/images/demo_landscape_plan_2d.jpg';

// Deliverables of extended tools
import elevationDrawing from '../assets/images/demo_elevation_drawing.jpg';
import realEstatePoster from '../assets/images/demo_realestate_poster.jpg';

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
