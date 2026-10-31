import { LogOut, Stethoscope } from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar';
import { navigationFor, navItemForPath } from '@/config/navigation';
import { Me, useLogoutMutation, useProfileQuery } from '@/services/api';

const ROLE_LABEL: Record<Me['role'], string> = {
  hospital_admin: 'Hospital admin',
  manager: 'Manager',
  front_desk: 'Front desk',
  doctor: 'Doctor',
  owner: 'Medigrant owner',
};

export function AppSidebar({ me }: { me: Me }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [logout] = useLogoutMutation();
  const { data: profile } = useProfileQuery();
  const groups = navigationFor(me.role);
  const activeTo = navItemForPath(location.pathname)?.to;

  async function onSignOut() {
    await logout();
    navigate('/', { replace: true });
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="pointer-events-none hover:bg-transparent">
              <div className="flex aspect-square size-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-md shadow-teal-600/30">
                <Stethoscope className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">Medigrant</span>
                <span className="truncate text-xs text-muted-foreground">{ROLE_LABEL[me.role]}</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = item.to === activeTo;
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                        <NavLink to={item.to}>
                          <item.icon />
                          <span>{item.title}</span>
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center gap-3 rounded-md p-2">
          <Avatar className="size-8">
            <AvatarFallback>{initials(profile?.name ?? ROLE_LABEL[me.role])}</AvatarFallback>
          </Avatar>
          <div className="grid min-w-0 flex-1 text-sm leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate font-medium">{profile?.name ?? '...'}</span>
            <span className="truncate text-xs text-muted-foreground">{profile?.email}</span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 group-data-[collapsible=icon]:hidden"
            onClick={onSignOut}
            aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </Button>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function initials(name: string) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
