jest.mock('react-native', () => ({
  Linking: { openURL: jest.fn() },
}));

jest.mock('../src/services/kioskApi', () => ({
  fetchAdminPin: jest.fn(),
}));

jest.mock('../src/services/supabaseClient', () => ({
  supabase: { from: jest.fn() },
}));

jest.mock('../src/utils/tokenCache', () => ({
  tokenCache: {
    getToken: jest.fn(),
    saveToken: jest.fn(),
    clearToken: jest.fn(),
  },
}));

import { buildLogtoUser, resolveLogtoModuleAccess } from '../src/services/logtoAuth';

describe('Logto mobile_access_modules filtering', () => {
  test('Inventory only when attendance is false and inventory is true', () => {
    const info = {
      sub: 'user-1',
      name: 'Store Manager',
      custom_data: {
        mobile_access_modules: {
          attendance: false,
          inventory: true,
        },
      },
    };

    expect(resolveLogtoModuleAccess(info)).toEqual({
      attendance: false,
      inventory: true,
    });

    const user = buildLogtoUser(info);
    expect(user.publicMetadata.access).toEqual({
      attendance: false,
      inventory: true,
    });
  });

  test('Face Attendance only when attendance is true and inventory is false', () => {
    const info = {
      sub: 'user-2',
      name: 'Kiosk Staff',
      custom_data: {
        mobile_access_modules: {
          attendance: true,
          inventory: false,
        },
      },
    };

    expect(resolveLogtoModuleAccess(info)).toEqual({
      attendance: true,
      inventory: false,
    });
  });

  test('Both enabled when both are true', () => {
    const info = {
      sub: 'user-3',
      custom_data: {
        mobile_access_modules: {
          attendance: true,
          inventory: true,
        },
      },
    };

    expect(resolveLogtoModuleAccess(info)).toEqual({
      attendance: true,
      inventory: true,
    });
  });

  test('Defaults to both enabled when mobile_access_modules is omitted', () => {
    const info = {
      sub: 'user-4',
      custom_data: {},
    };

    expect(resolveLogtoModuleAccess(info)).toEqual({
      attendance: true,
      inventory: true,
    });
  });

  test('Reads nested attendance_app.mobile_access_modules from Logto custom_data', () => {
    const info = {
      sub: 'user-nested',
      custom_data: {
        'fire-os_app': {
          role: 'demoooo',
        },
        attendance_app: {
          role: 'BRAND_ADMIN',
          mobile_access_modules: {
            inventory: true,
            attendance: false,
          },
        },
      },
    };

    expect(resolveLogtoModuleAccess(info)).toEqual({
      attendance: false,
      inventory: true,
    });
  });

  test('Both disabled when both are false', () => {
    const info = {
      sub: 'user-5',
      custom_data: {
        mobile_access_modules: {
          attendance: false,
          inventory: false,
        },
      },
    };

    expect(resolveLogtoModuleAccess(info)).toEqual({
      attendance: false,
      inventory: false,
    });
  });
});
