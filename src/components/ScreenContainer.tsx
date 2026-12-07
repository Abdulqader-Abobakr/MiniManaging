import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';

interface ScreenContainerProps {
  children: React.ReactNode;
  edges?: Edge[];
  keyboardAware?: boolean;
  style?: ViewStyle;
}

export function ScreenContainer({
  children,
  edges = ['left', 'right'],
  keyboardAware = false,
  style,
}: ScreenContainerProps) {
  const { colors } = useTheme();

  const content = (
    <View style={[styles.inner, { backgroundColor: colors.background }, style]}>
      {children}
    </View>
  );

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      {keyboardAware ? (
        <KeyboardAvoidingView
          style={styles.safe}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  inner: {
    flex: 1,
  },
});
