export enum NavOperationType {
  Download = 0,
  Upload
}

export interface NavNotification {
  id: string;
  url: string;
  file: File | null;
  note: string;
  operation: NavOperationType;
  extraInfo?: any;
  completed: boolean;
  failed: boolean;
  total: number;
  loaded: number;
}
