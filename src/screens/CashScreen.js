import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function CashScreen({ navigation }) {
  const insets = useSafeAreaInsets();

  return (
    <View className="flex-1 bg-[#111318]" style={{ paddingTop: insets.top }}>
      <View className="px-4 pt-3 pb-3 flex-row items-center border-b border-[#1E293B]">
        <TouchableOpacity
          onPress={() => navigation.openDrawer()}
          className="w-10 h-10 rounded-full bg-[#1A202C] items-center justify-center mr-3"
        >
          <Text className="text-white text-lg">☰</Text>
        </TouchableOpacity>
        <View className="flex-1">
          <Text className="text-white text-lg font-bold">Cash Management</Text>
          <Text className="text-[#94A3B8] text-xs">
            Track cash drawer entries, petty cash, and shift reconciliations
          </Text>
        </View>
      </View>

      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-white text-xl font-bold text-center">Cash Management</Text>
        <Text className="text-[#94A3B8] text-xs text-center mt-2">
          Cash drawer &amp; shift controls will be added here.
        </Text>
      </View>
    </View>
  );
}
