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
    <section class="relative h-80 overflow-hidden rounded-lg bg-slate-800">
      <demo-renderer-badge *dotCMSShowWhen="UVE_MODE.EDIT" kind="angular" />
      @if (imageId(); as id) {
        <img class="absolute inset-0 h-full w-full object-cover opacity-70" [ngSrc]="id" fill priority alt="" />
      }
      <div class="relative flex h-full flex-col justify-end p-10 text-white">
        <h1 class="text-5xl font-semibold tracking-tight">
          <dotcms-editable-text fieldName="title" [contentlet]="$any(contentlet())" />
        </h1>
        <p class="mt-3 max-w-2xl text-lg text-white/90">{{ contentlet().subtitle }}</p>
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
