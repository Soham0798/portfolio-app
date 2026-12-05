'use client';

import { createContext, useContext, useState } from 'react';

type Profile = 'sameer' | 'snehal' | 'soham' | 'combined' | 'personal' | 'retirement';

interface ProfileContextType {
    profile: Profile;
    setProfile: (p: Profile) => void;
    isDemo: boolean;
    setIsDemo: (v: boolean) => void;
}

const ProfileContext = createContext<ProfileContextType>({
    profile: 'combined',
    setProfile: () => { },
    isDemo: false,
    setIsDemo: () => { },
});

export function ProfileProvider({ children }: { children: React.ReactNode }) {
    const [profile, setProfile] = useState<Profile>('combined');
    const [isDemo, setIsDemo] = useState(false);
    return (
        <ProfileContext.Provider value={{ profile, setProfile, isDemo, setIsDemo }}>
            {children}
        </ProfileContext.Provider>
    );
}

export function useProfile() {
    return useContext(ProfileContext);
}
