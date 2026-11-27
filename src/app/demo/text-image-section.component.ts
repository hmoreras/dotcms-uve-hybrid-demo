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
    <section class="grid items-center gap-10 py-8 md:grid-cols-2">
      <div [class.md:order-2]="right()">
        @if (imageId(); as id) {
          <img class="aspect-[4/3] w-full rounded-lg object-cover" [ngSrc]="id" width="900" height="675" alt="" />
        }
      </div>
      <div>
        <h3 class="text-2xl font-semibold text-slate-900">{{ contentlet().title }}</h3>
        <div class="prose prose-slate mt-3" [innerHTML]="contentlet().description"></div>
        @if (contentlet().ctaLabel) {
          <a class="mt-4 inline-block font-medium text-indigo-700 hover:underline" href="#">{{ contentlet().ctaLabel }} →</a>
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
