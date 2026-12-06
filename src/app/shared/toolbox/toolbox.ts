import { Component, Input } from '@angular/core';
import { DraggablePanelDirective } from './draggable-panel.directive';
import { ToolboxCorner } from './toolbox-corner-type';

@Component({
  selector: 'app-toolbox',
  imports: [DraggablePanelDirective],
  templateUrl: './toolbox.html',
  styleUrl: './toolbox.scss'
})
export class Toolbox {

  @Input() title = '';
  @Input() visible = true;
  @Input() corner: ToolboxCorner = 'top-right';

}
