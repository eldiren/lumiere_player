export enum NavOperationType {
  Download = 0,
  Upload,
}

export interface NavNotification {
  url: string;
  file: File | null;
  note: string;
  operation: NavOperationType;
  extraInfo?: any;
}

export interface NavNotificationComponent {
  id: string;
  url: string;
  file: File | null;
  operation: NavOperationType;
  note: string;
  extraInfo?: any;
  remove: (id: string) => void;
}
