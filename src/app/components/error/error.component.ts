import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export const ERROR_COPY: Record<number | 'default', { heading: string; body: string }> = {
    403: {
        heading: 'Access Denied',
        body: "Sorry, you don't have permission to view this page.",
    },
    404: {
        heading: "Something's missing.",
        body: "Sorry, we can't find that page. You'll find lots to explore on the home page.",
    },
    default: {
        heading: 'Something went wrong.',
        body: 'An unexpected error occurred. Please try again later.',
    },
};

@Component({
    selector: 'app-error',
    imports: [RouterLink],
    template: `
        <section class="flex min-h-[50vh] items-center justify-center rounded-2xl border border-line bg-surface px-6 py-16">
            <div class="mx-auto max-w-xl text-center">
                <p class="eyebrow justify-center text-muted">Error {{ status() }}</p>
                <h1 class="mt-4 font-display text-7xl font-bold text-ink lg:text-8xl">{{ status() }}</h1>
                <p class="mt-4 text-2xl font-semibold text-ink">{{ heading() }}</p>
                <p class="mt-2 text-lg text-muted">{{ body() }}</p>
                <a routerLink="/" class="mt-8 inline-flex rounded-full bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-strong">
                    Return home
                </a>
            </div>
        </section>
    `,
})
export class ErrorComponent {
    status = input<number>(500);
    heading = input<string>(ERROR_COPY['default'].heading);
    body = input<string>(ERROR_COPY['default'].body);
}
