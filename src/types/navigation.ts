import { DeliveryStatus } from './domain';

export type MainTabParamList = {
  DashboardTab: undefined;
  UndeliveredOrdersTab: undefined;
  CompletedOrdersTab: undefined;
  DebtsTab: undefined;
  CustomersTab: undefined;
};

export type RootStackParamList = {
  MainTabs: {
    screen?: keyof MainTabParamList;
  } | undefined;
  CustomerDetail: {
    customerId: number;
  };
  CustomerForm: {
    customerId?: number;
  } | undefined;
  OrderDetail: {
    orderId: number;
    openPaymentModal?: boolean;
  };
  OrderForm: {
    orderId?: number;
    customerId?: number;
    initialDeliveryStatus?: DeliveryStatus;
  } | undefined;
  Reports: undefined;
  Settings: undefined;
  BackupRestore: undefined;
  PinSetup: {
    mode: 'setup' | 'change';
  };
};
