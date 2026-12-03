import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { DotCMSShowWhenDirective } from '@dotcms/angular';
import { UVE_MODE } from '@dotcms/types';

import { RendererBadgeComponent } from './renderer-badge.component';

/**
 * Native Angular version of the DemoTextImageSection VTL widget ("migrated" section).
 * It reads the same fields the VTL widget uses, so editors don't notice the migration.
 */
@Component({
  selector: 'demo-text-image-section',
  imports: [NgOptimizedImage, DotCMSShowWhenDirective, RendererBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative">
    <demo-renderer-badge *dotCMSShowWhen="UVE_MODE.EDIT" kind="angular" />
    <section class="grid items-center gap-10 py-10 md:grid-cols-2 md:gap-14">
      <div [class.md:order-2]="right()">
        @if (imageId(); as id) {
          <img class="aspect-[4/3] w-full rounded-2xl object-cover shadow-sm ring-1 ring-line" [ngSrc]="id" width="900" height="675" alt="" />
        }
      </div>
      <div>
        <h3 class="text-3xl font-semibold leading-tight text-ink">{{ contentlet().title }}</h3>
        <div class="prose mt-4" [innerHTML]="contentlet().description"></div>
        @if (contentlet().ctaLabel) {
          <a class="mt-6 inline-flex items-center gap-1 rounded-full bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-strong" href="#">{{ contentlet().ctaLabel }} <span aria-hidden="true">→</span></a>
        }
      </div>
    </section>
    </div>
  `,
})
export class TextImageSectionComponent {
  contentlet = input.required<{
    title?: string;
    description?: string;
    ctaLabel?: string;
    imageDirection?: string;
    image?: string | { identifier?: string };
  }>();
  UVE_MODE = UVE_MODE;
  right = computed(() => this.contentlet().imageDirection === 'Right');
  imageId = computed(() => {
    const img = this.contentlet().image;
    return typeof img === 'string' ? img : img?.identifier;
  });
}
