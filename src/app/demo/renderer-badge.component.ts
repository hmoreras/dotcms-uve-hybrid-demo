import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Editor-only label that tells the audience how each section is rendered. */
@Component({
  selector: 'demo-renderer-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="absolute right-2 top-2 z-10 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium shadow"
      [class]="kind() === 'angular' ? 'bg-rose-600 text-white' : 'bg-amber-400 text-amber-950'"
    >
      {{ kind() === 'angular' ? 'Angular component' : 'VTL section (rendered by dotCMS)' }}
    </span>
  `,
})
export class RendererBadgeComponent {
  kind = input.required<'angular' | 'vtl'>();
}
