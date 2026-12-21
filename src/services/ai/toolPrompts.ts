/**
 * Per-tool instruction prompts for the shared StudioWorkspace.
 *
 * Ported from the production Opzen tools (Renovation, FloorPlan, ViewSync,
 * ImageEditor, extended tools) so that every Archipics tool sends a task-specific
 * instruction to the image model instead of only the raw user prompt.
 */

export interface ToolPromptOption {
  label: string;
  value: string;
}

export interface ToolPromptInput {
  toolId: string;
  mode: string | null;
  userPrompt: string;
  options: ToolPromptOption[];
  aspectRatio: string;
  hasSourceImage: boolean;
  hasMask: boolean;
}

const SINGLE_FRAME =
  'IMPORTANT: Generate one single, unified, full-frame image (no collage, no split screen, no text overlay, no watermark).';

const KEEP_GEOMETRY =
  'Keep the exact building geometry, proportions, openings and camera angle of the input image.';

type InstructionFn = (ctx: ToolPromptInput) => string;

const FLOORPLAN: Record<string, InstructionFn> = {
  arch: () =>
    'Convert this 2D architectural floor plan into a photorealistic 3D cutaway rendering. Keep every wall, door, window and room exactly where it is on the plan.',
  interior: () =>
    'Convert this 2D apartment floor plan into a fully furnished, photorealistic 3D interior cutaway rendering. Keep the exact wall layout and room sizes of the plan.',
  urban: () =>
    'Convert this urban planning 2D map into a realistic 3D aerial rendering. Respect the road network, plots and building footprints. Photorealistic, high detail.',
  landscape: () =>
    'Convert this landscape / garden 2D plan into a realistic 3D rendering. Respect the layout of paths, water and planting beds. Photorealistic, high detail vegetation.',
};

const RENOVATION: Record<string, InstructionFn> = {
  // Giống Opzen Renovation.tsx (interior / exterior / landscape / spatial)
  interior: () => 'Expert Interior Renovation:',
  exterior: () => 'Expert Architectural Facade Renovation:',
  landscape: () => 'Expert Landscape Gardening and Outdoor Design:',
  spatial: () => 'Expert Spatial Integration and Functional Design:',
  // Tên chế độ cũ (giữ tương thích lịch sử)
  facade: () => 'Expert Architectural Facade Renovation:',
  living: () => 'Expert Interior Renovation of this living room:',
  kitchen: () => 'Expert Interior Renovation of this kitchen:',
  garden: () => 'Expert Landscape Gardening and Outdoor Design:',
};

const VIEWSYNC: Record<string, InstructionFn> = {
  sync: () =>
    'Based on the design in the reference image, re-render the SAME building/space from the new camera position described below.',
  creative: () =>
    'Based on the design in the reference image, create an artistic new viewpoint of the SAME building/space as described below.',
  batch: () =>
    'Based on the design in the reference image, render a consistent alternative camera angle of the SAME project for a presentation set.',
  relight: () =>
    'Keep the exact camera, geometry and materials of the reference image and only change the time of day / lighting as described below.',
};

const EDITOR_TASK: Record<string, string> = {
  inpaint: 'Replace the selected object(s) as described.',
  remove: 'Remove the unwanted objects and reconstruct the background seamlessly.',
  add: 'Add the new element(s) described, matching perspective, scale and lighting.',
  material: 'Change the surface material of the selected area as described.',
};

const EXTENDED: Record<string, InstructionFn> = {
  rerender: () =>
    `Re-render this architectural image with the new style / weather / atmosphere described below. ${KEEP_GEOMETRY}`,
  'text-to-image': () => 'Create a photorealistic, award-winning architectural visualization:',
  'image-to-image': () =>
    `Transform this rough 3D model / SketchUp screenshot into a finished photorealistic architectural render. ${KEEP_GEOMETRY}`,
  'sketch-to-render': () =>
    `Turn this hand-drawn architectural sketch into a photorealistic render. Follow the sketch's geometry, proportions and viewpoint exactly.`,
  'edit-by-note': () => 'Edit this image following the architect notes below. Only change what the notes ask for.',
  upscale: () =>
    'Upscale and enhance this image to ultra-high resolution. Keep the content 100% identical; sharpen textures and edges, remove noise and compression artifacts. Do not add, remove or move any object.',
  'real-estate-poster': () =>
    'Design a luxury real-estate marketing poster that uses this property image as the hero visual: elegant editorial layout, premium serif headline area, a refined dark/gold information panel with icon placeholders. Keep the property photo realistic and recognisable.',
  'drawing-generator': () =>
    'Convert this 3D architectural image into a clean 2D technical line drawing (CAD style): crisp black linework on a pure white background, hatching for materials, no colours, no shading, no perspective distortion.',
  'image-analysis': () =>
    'Create an architectural analysis board from this image: overlay clean diagram annotations showing massing, a material palette with swatches, sun/light direction arrows and a proportion grid. Keep the original photo visible underneath.',
  'material-change': () =>
    `Change the surface materials in this image as described below. ${KEEP_GEOMETRY} Keep lighting consistent.`,
  relighting: () =>
    `Relight this architectural scene as described below. ${KEEP_GEOMETRY} Keep all materials identical.`,
  'prompt-suggester': () => 'Create a photorealistic architectural visualization:',
};

/** Tools that cannot run without an input image. */
export function toolRequiresSource(toolId: string): boolean {
  return !['text-to-image', 'prompt-suggester'].includes(toolId);
}

function formatOptions(options: ToolPromptOption[]): string {
  const parts = options
    .filter((o) => o.value && o.value.trim())
    .map((o) => `${o.label}: ${o.value}`);
  return parts.length ? `Settings — ${parts.join('; ')}.` : '';
}

export function buildToolPrompt(input: ToolPromptInput): string {
  const mode = input.mode || '';
  const userPrompt = input.userPrompt.trim();
  const settings = formatOptions(input.options);
  const tail = [settings, `Aspect ratio: ${input.aspectRatio}.`, SINGLE_FRAME];

  switch (input.toolId) {
    case 'floorplan': {
      const instr = (FLOORPLAN[mode] || FLOORPLAN.arch)(input);
      return [instr, userPrompt, ...tail].filter(Boolean).join(' ');
    }
    case 'renovation': {
      const prefix = (RENOVATION[mode] || RENOVATION.facade)(input);
      const maskRule = input.hasMask ? ' Apply changes ONLY to the RED MASKED region.' : '';
      return [
        `${prefix} ${userPrompt}.`,
        'Maintain the existing structure, design logic, openings, camera angle and site constraints.' + maskRule,
        ...tail,
      ]
        .filter(Boolean)
        .join(' ');
    }
    case 'viewsync': {
      const instr = (VIEWSYNC[mode] || VIEWSYNC.sync)(input);
      return [
        instr,
        userPrompt,
        'Preserve all original architectural details, materials and colours. Photorealistic photography.',
        ...tail,
      ]
        .filter(Boolean)
        .join(' ');
    }
    case 'editor': {
      const task = EDITOR_TASK[mode] || EDITOR_TASK.inpaint;
      if (input.hasMask) {
        return [
          'I have provided two images. 1. The original image. 2. The same image with a RED MASK overlay.',
          `TASK: Edit ONLY the RED MASK area. ${task} Instruction: "${userPrompt}".`,
          'Blend naturally with the surrounding perspective, lighting and shadows. Everything outside the mask must stay identical, and the result must not contain any red overlay.',
          ...tail,
        ]
          .filter(Boolean)
          .join(' ');
      }
      return [
        `Edit this image. ${task} ${userPrompt}.`,
        'Keep the main composition and apply only the described changes.',
        ...tail,
      ]
        .filter(Boolean)
        .join(' ');
    }
    default: {
      const instrFn = EXTENDED[input.toolId];
      const instr = instrFn ? instrFn(input) : 'Architectural visualization task:';
      return [instr, userPrompt, ...tail].filter(Boolean).join(' ');
    }
  }
}
