import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { DotCMSEditableTextComponent, DotCMSShowWhenDirective } from '@dotcms/angular';
import { UVE_MODE } from '@dotcms/types';

import { RendererBadgeComponent } from './renderer-badge.component';

/** Native Angular component for the DemoBanner content type. */
@Component({
  selector: 'demo-banner',
  imports: [NgOptimizedImage, DotCMSEditableTextComponent, DotCMSShowWhenDirective, RendererBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="relative min-h-[22rem] overflow-hidden rounded-2xl bg-ink shadow-sm">
      <demo-renderer-badge *dotCMSShowWhen="UVE_MODE.EDIT" kind="angular" />
      @if (imageId(); as id) {
        <img class="absolute inset-0 h-full w-full object-cover opacity-60 mix-blend-luminosity" [ngSrc]="id" fill priority alt="" />
      }
      <!-- Theme: navy-to-teal wash over the CMS image, so any picture reads as on-brand. -->
      <div class="absolute inset-0 bg-gradient-to-tr from-ink via-ink/80 to-accent/40"></div>
      <div class="relative flex min-h-[22rem] flex-col justify-end gap-4 p-8 text-white md:p-12">
        <span class="eyebrow text-white/70">Northpoint</span>
        <h1 class="max-w-3xl text-4xl font-bold leading-[1.05] md:text-6xl">
          <dotcms-editable-text fieldName="title" [contentlet]="$any(contentlet())" />
        </h1>
        @if (contentlet().subtitle) {
          <p class="max-w-2xl text-lg text-white/80 md:text-xl">{{ contentlet().subtitle }}</p>
        }
      </div>
    </section>
  `,
})
export class BannerComponent {
  contentlet = input.required<{ title: string; subtitle?: string; image?: string | { identifier?: string } }>();
  UVE_MODE = UVE_MODE;
  imageId = () => {
    const img = this.contentlet().image;
    return typeof img === 'string' ? img : img?.identifier;
  };
}
