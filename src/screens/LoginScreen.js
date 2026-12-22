import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { OAUTH_REDIRECT_URL } from '../services/logtoAuth';

export default function LoginScreen({ navigation }) {
  const { isSignedIn, user, signInWithLogto, handleOAuthCallback } = useAuth();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isSignedIn && user) {
      navigation.replace('MainDrawer');
    }
  }, [isSignedIn, user, navigation]);

  const processCallbackUrl = useCallback(
    async url => {
      if (!url || !url.startsWith(OAUTH_REDIRECT_URL)) return;
      setLoading(true);
      try {
        await handleOAuthCallback(url);
      } catch (err) {
        Alert.alert('Logto Sign-In Failed', err?.message || 'Could not complete sign-in.');
      } finally {
        setLoading(false);
      }
    },
    [handleOAuthCallback],
  );

  useEffect(() => {
    Linking.getInitialURL().then(url => {
      if (url) processCallbackUrl(url);
    });
    const sub = Linking.addEventListener('url', event => {
      processCallbackUrl(event?.url);
    });
    return () => sub.remove();
  }, [processCallbackUrl]);

  const onLogtoPress = async () => {
    setLoading(true);
    try {
      await signInWithLogto();
    } catch (err) {
      setLoading(false);
      Alert.alert('Logto Sign-In Error', err?.message || 'Unable to launch Logto SSO.');
    }
  };

  return (
    <View className="flex-1 bg-[#111318] justify-center px-6">
      <View className="items-center mb-8">
        <View className="w-20 h-20 rounded-full bg-[#1A202C] border border-[#2D3748] items-center justify-center mb-4">
          <View className="w-10 h-10 rounded-xl border-2 border-[#0C83C6]" />
        </View>
        <Text className="text-white text-2xl font-bold">Attendo: Face</Text>
        <Text className="text-[#94A3B8] text-sm mt-1 text-center">
          Sign in with your Logto email or phone number
        </Text>
      </View>

      <View className="bg-[#1A202C] rounded-3xl p-6 border border-[#2D3748]">
        <Text className="text-white text-base font-bold text-center mb-1">Welcome Back</Text>
        <Text className="text-[#94A3B8] text-xs text-center mb-5">
          Sign in via Logto SSO using your email or phone
        </Text>

        <TouchableOpacity
          onPress={onLogtoPress}
          disabled={loading}
          activeOpacity={0.85}
          className={`flex-row items-center justify-center rounded-xl py-3.5 px-4 bg-white border border-[#E2E8F0] ${
            loading ? 'opacity-70' : ''
          }`}
        >
          {loading ? (
            <ActivityIndicator color="#1F2937" />
          ) : (
            <>
              <View className="w-6 h-6 rounded-full bg-[#EEF2FF] border border-[#C7D2FE] items-center justify-center mr-3">
                <Text className="text-[#4F46E5] text-sm font-extrabold">L</Text>
              </View>
              <Text className="text-[#1F2937] text-[15px] font-bold">Continue with Logto SSO</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}
