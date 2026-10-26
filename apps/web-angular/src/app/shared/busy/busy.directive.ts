import { Directive, ElementRef, booleanAttribute, inject, input } from '@angular/core';

/**
 * Un botón «ocupado» mientras su petición está en vuelo: muestra el giro
 * (`.busy`), lo anuncia (`aria-busy`, `aria-disabled`) y se traga cualquier
 * clic (también el sintético del Enter en un formulario), pero **no se
 * deshabilita**: un botón deshabilitado suelta el foco al `<body>`, y si la
 * petición falla quien usa teclado o lector se queda sin saber dónde estaba
 * (U-74). Al terminar, el foco sigue en el botón o donde el componente lo
 * lleve a propósito.
 *
 * Uso: `<button [appBusy]="sending()" [disabled]="!valid()">` — lo que sigue
 * deshabilitando el botón es solo la validación, nunca el estado de envío.
 */
@Directive({
  selector: '[appBusy]',
  standalone: true,
  host: {
    '[class.busy]': 'appBusy()',
    '[attr.aria-busy]': 'appBusy() ? "true" : null',
    '[attr.aria-disabled]': 'appBusy() ? "true" : null',
  },
})
export class BusyDirective {
  readonly appBusy = input(false, { transform: booleanAttribute });

  constructor() {
    const element = inject(ElementRef).nativeElement as HTMLElement;
    // Capture phase on the target runs before the component's own (click):
    // while busy, nothing downstream ever sees the click.
    element.addEventListener('click', (event) => {
      if (this.appBusy()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, { capture: true });
  }
}
