import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  createNativeStackNavigator,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  BackupRestoreScreen,
  CompletedOrdersScreen,
  CustomerDetailScreen,
  CustomerFormScreen,
  CustomersScreen,
  DashboardScreen,
  DebtsScreen,
  OrderDetailScreen,
  OrderFormScreen,
  PinSetupScreen,
  SettingsScreen,
  UndeliveredOrdersScreen,
} from '../screens';
import { fonts, useTheme } from '../theme';
import { MainTabParamList, RootStackParamList } from '../types';

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function PinSetupRouteScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'PinSetup'>) {
  return (
    <PinSetupScreen
      mode={route.params.mode}
      onFinished={() => navigation.goBack()}
    />
  );
}

function MainTabsNavigator() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 6);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerStyle: {
          backgroundColor: colors.surface,
        },
        headerTitleStyle: {
          fontFamily: fonts.bold,
          fontSize: 17,
          color: colors.text,
        },
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.tabBarBg,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 60 + bottomInset,
          paddingBottom: bottomInset,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontFamily: fonts.semibold,
          fontSize: 11,
        },
        tabBarIcon: ({ focused, color, size }) => {
          let iconName: keyof typeof Ionicons.glyphMap = 'home-outline';
          if (route.name === 'DashboardTab') {
            iconName = focused ? 'home' : 'home-outline';
          } else if (route.name === 'UndeliveredOrdersTab') {
            iconName = focused ? 'time' : 'time-outline';
          } else if (route.name === 'CompletedOrdersTab') {
            iconName = focused
              ? 'checkmark-done-circle'
              : 'checkmark-done-circle-outline';
          } else if (route.name === 'DebtsTab') {
            iconName = focused ? 'wallet' : 'wallet-outline';
          } else if (route.name === 'CustomersTab') {
            iconName = focused ? 'people' : 'people-outline';
          }
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="DashboardTab"
        component={DashboardScreen}
        options={{ title: 'الرئيسية', headerShown: false }}
      />
      <Tab.Screen
        name="UndeliveredOrdersTab"
        component={UndeliveredOrdersScreen}
        options={{ title: 'غير المسلمة', headerTitle: 'الطلبات غير المسلمة' }}
      />
      <Tab.Screen
        name="CompletedOrdersTab"
        component={CompletedOrdersScreen}
        options={{ title: 'المنجزة', headerTitle: 'الطلبات المنجزة' }}
      />
      <Tab.Screen
        name="DebtsTab"
        component={DebtsScreen}
        options={{ title: 'الديون', headerTitle: 'الديون والمبالغ المتبقية' }}
      />
      <Tab.Screen
        name="CustomersTab"
        component={CustomersScreen}
        options={{ title: 'العملاء', headerTitle: 'إدارة العملاء' }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { colors } = useTheme();

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface,
        },
        headerTintColor: colors.text,
        headerTitleStyle: {
          fontFamily: fonts.bold,
          fontSize: 17,
          color: colors.text,
        },
        headerShadowVisible: false,
        contentStyle: {
          backgroundColor: colors.background,
        },
      }}
    >
      <Stack.Screen
        name="MainTabs"
        component={MainTabsNavigator}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="CustomerDetail"
        component={CustomerDetailScreen}
        options={{ title: 'ملف العميل' }}
      />
      <Stack.Screen
        name="CustomerForm"
        component={CustomerFormScreen}
        options={{ title: 'تعديل بيانات العميل' }}
      />
      <Stack.Screen
        name="OrderDetail"
        component={OrderDetailScreen}
        options={{ title: 'تفاصيل الطلب' }}
      />
      <Stack.Screen
        name="OrderForm"
        component={OrderFormScreen}
        options={{ title: 'إضافة طلب جديد' }}
      />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: 'الإعدادات' }}
      />
      <Stack.Screen
        name="BackupRestore"
        component={BackupRestoreScreen}
        options={{ title: 'النسخ الاحتياطي والاستعادة' }}
      />
      <Stack.Screen
        name="PinSetup"
        component={PinSetupRouteScreen}
        options={{ title: 'إعداد رمز PIN' }}
      />
    </Stack.Navigator>
  );
}
