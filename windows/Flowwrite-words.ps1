# Untied Type's local desktop word manager. No elevation or network access required.
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
# Use the built-in modules for this PowerShell host even when the shortcut is
# launched from a process that has a different PSModulePath.
foreach ($moduleName in @('Microsoft.PowerShell.Management','Microsoft.PowerShell.Utility','Microsoft.PowerShell.Security')) {
    Import-Module -Name ([IO.Path]::Combine($PSHOME, 'Modules', $moduleName, "$moduleName.psd1")) -ErrorAction Stop
}
$helper = Join-Path $PSScriptRoot 'personal-words.ps1'
$selfSignature = Get-AuthenticodeSignature -LiteralPath $PSCommandPath
if ($selfSignature.Status -eq 'Valid') {
    $helperSignature = Get-AuthenticodeSignature -LiteralPath $helper
    if ($helperSignature.Status -ne 'Valid' -or $helperSignature.SignerCertificate.Thumbprint -ne $selfSignature.SignerCertificate.Thumbprint -or !$helperSignature.TimeStamperCertificate) {
        throw 'The signed personal-word helper does not match the desktop app publisher.'
    }
} elseif ($selfSignature.Status -ne 'NotSigned') { throw 'The desktop app has an invalid signature.' }
. $helper
$profilePath = Get-FlowwriteProfilePath
$settingsKey = Get-FlowwriteSettingsKey
$testFolder = $null
$script:testFailure = $null
$script:testRegistered = $false
if ($SelfTest) {
    $testId = [Guid]::NewGuid().ToString('N')
    $testFolder = Join-Path (Split-Path -Parent $PSScriptRoot) "qa/desktop-ui-test-$testId"
    $profilePath = Join-Path $testFolder 'flowwrite-personal.tsv'
    $settingsKey = "Software\Flowwrite\Tests\$testId"
}
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
# Give the window its own stable taskbar identity, matching the desktop and
# Start menu shortcuts. Set it before WPF creates any application windows.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class FlowwriteWindowIdentity {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern int SetCurrentProcessExplicitAppUserModelID(string appId);

    [DllImport("shell32.dll")]
    private static extern int GetCurrentProcessExplicitAppUserModelID(out IntPtr appId);

    public static string Read() {
        IntPtr appId;
        Marshal.ThrowExceptionForHR(GetCurrentProcessExplicitAppUserModelID(out appId));
        try { return Marshal.PtrToStringUni(appId); }
        finally { Marshal.FreeCoTaskMem(appId); }
    }
}
'@
[Runtime.InteropServices.Marshal]::ThrowExceptionForHR([FlowwriteWindowIdentity]::SetCurrentProcessExplicitAppUserModelID('Flowwrite.Desktop.Words'))
# This layout is trusted application code. Personal words are supplied only
# as text or data bindings and never parsed as markup.
$layout = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Untied Type" Width="514" SizeToContent="Height" WindowStartupLocation="CenterScreen"
        WindowStyle="None" ResizeMode="CanMinimize" ShowInTaskbar="True"
        FontFamily="Segoe UI" FontSize="18" Foreground="#141414" Background="#FFFFFF"
        UseLayoutRounding="True" TextOptions.TextFormattingMode="Ideal">
  <WindowChrome.WindowChrome>
    <WindowChrome CaptionHeight="62" ResizeBorderThickness="0" GlassFrameThickness="0"
                  CornerRadius="15" UseAeroCaptionButtons="False"/>
  </WindowChrome.WindowChrome>
  <Window.Resources>
    <SolidColorBrush x:Key="Ink" Color="#080808"/>
    <SolidColorBrush x:Key="Mist" Color="#F1F1F0"/>
    <!-- The focus adorner is keyboard-only. Clicking a control never paints
         a persistent focus rectangle over its surface. -->
    <Style x:Key="KeyboardFocus" TargetType="Control">
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Control">
            <Border BorderBrush="#080808" BorderThickness="1.5" CornerRadius="12" Margin="-3" IsHitTestVisible="False"/>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <Style x:Key="PillFocus" TargetType="Control">
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Control">
            <Border BorderBrush="#080808" BorderThickness="1.5" CornerRadius="20" Margin="-4" IsHitTestVisible="False"/>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <!-- Paint feedback on a non-interactive layer so neither the text nor
         the control geometry changes as the pointer crosses its edges. -->
    <Style x:Key="HoverWash" TargetType="Border">
      <Setter Property="Opacity" Value="0"/>
      <Setter Property="IsHitTestVisible" Value="False"/>
      <Style.Triggers>
        <DataTrigger Binding="{Binding IsMouseOver, RelativeSource={RelativeSource TemplatedParent}}" Value="True">
          <DataTrigger.EnterActions>
            <BeginStoryboard><Storyboard>
              <DoubleAnimation Storyboard.TargetProperty="Opacity" To="1" Duration="0:0:0.14" DecelerationRatio="0.7"/>
            </Storyboard></BeginStoryboard>
          </DataTrigger.EnterActions>
          <DataTrigger.ExitActions>
            <BeginStoryboard><Storyboard>
              <DoubleAnimation Storyboard.TargetProperty="Opacity" To="0" Duration="0:0:0.18" DecelerationRatio="0.7"/>
            </Storyboard></BeginStoryboard>
          </DataTrigger.ExitActions>
        </DataTrigger>
      </Style.Triggers>
    </Style>
    <Geometry x:Key="Arrow">M1,10 H22 M15,3 L22,10 15,17</Geometry>
    <Style x:Key="ArrowStyle" TargetType="Path">
      <Setter Property="Data" Value="{StaticResource Arrow}"/>
      <Setter Property="Width" Value="24"/><Setter Property="Height" Value="20"/>
      <Setter Property="Stroke" Value="#151515"/><Setter Property="StrokeThickness" Value="2.4"/>
      <Setter Property="StrokeStartLineCap" Value="Round"/><Setter Property="StrokeEndLineCap" Value="Round"/>
      <Setter Property="StrokeLineJoin" Value="Round"/>
      <Setter Property="HorizontalAlignment" Value="Center"/><Setter Property="VerticalAlignment" Value="Center"/>
    </Style>
    <Style TargetType="Button">
      <Setter Property="FocusVisualStyle" Value="{StaticResource KeyboardFocus}"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Foreground" Value="#141414"/>
      <Setter Property="Background" Value="Transparent"/>
      <Setter Property="BorderBrush" Value="Transparent"/>
      <Setter Property="BorderThickness" Value="0"/>
      <Setter Property="Padding" Value="7,3"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="HorizontalContentAlignment" Value="Center"/>
      <Setter Property="VerticalContentAlignment" Value="Center"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="Surface" CornerRadius="10" Background="{TemplateBinding Background}"
                    BorderThickness="{TemplateBinding BorderThickness}" BorderBrush="{TemplateBinding BorderBrush}">
              <Grid>
                <Border x:Name="Tint" Style="{StaticResource HoverWash}" Background="#10000000" CornerRadius="9"/>
                <Border x:Name="Press" CornerRadius="9" IsHitTestVisible="False"/>
                <ContentPresenter Margin="{TemplateBinding Padding}"
                    HorizontalAlignment="{TemplateBinding HorizontalContentAlignment}"
                    VerticalAlignment="{TemplateBinding VerticalContentAlignment}"/>
              </Grid>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsPressed" Value="True"><Setter TargetName="Press" Property="Background" Value="#1C000000"/></Trigger>
              <Trigger Property="Foreground" Value="White"><Setter TargetName="Tint" Property="Background" Value="#18FFFFFF"/></Trigger>
              <Trigger Property="IsEnabled" Value="False"><Setter TargetName="Surface" Property="Opacity" Value="0.5"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
    <!-- Keep a generous drag target around a slim vertical scroll thumb. -->
    <Style x:Key="ScrollPage" TargetType="RepeatButton">
      <Setter Property="Focusable" Value="False"/>
      <Setter Property="Template">
        <Setter.Value><ControlTemplate TargetType="RepeatButton"><Border Background="Transparent"/></ControlTemplate></Setter.Value>
      </Setter>
    </Style>
    <Style TargetType="ScrollBar">
      <Style.Triggers>
        <Trigger Property="Orientation" Value="Vertical">
          <Setter Property="Width" Value="16"/>
          <Setter Property="Template">
            <Setter.Value>
              <ControlTemplate TargetType="ScrollBar">
                <Track x:Name="PART_Track" IsDirectionReversed="True" Margin="0,4">
                  <Track.DecreaseRepeatButton>
                    <RepeatButton Command="ScrollBar.PageUpCommand" Style="{StaticResource ScrollPage}"/>
                  </Track.DecreaseRepeatButton>
                  <Track.Thumb>
                    <Thumb>
                      <Thumb.Template>
                        <ControlTemplate TargetType="Thumb">
                          <Grid Background="Transparent">
                            <Border Margin="5,0" CornerRadius="3" Background="#BBBBBB"/>
                            <Border Margin="5,0" CornerRadius="3" Style="{StaticResource HoverWash}" Background="#777777"/>
                          </Grid>
                        </ControlTemplate>
                      </Thumb.Template>
                    </Thumb>
                  </Track.Thumb>
                  <Track.IncreaseRepeatButton>
                    <RepeatButton Command="ScrollBar.PageDownCommand" Style="{StaticResource ScrollPage}"/>
                  </Track.IncreaseRepeatButton>
                </Track>
              </ControlTemplate>
            </Setter.Value>
          </Setter>
        </Trigger>
      </Style.Triggers>
    </Style>
    <Style TargetType="TextBox">
      <Setter Property="FontSize" Value="23"/>
      <Setter Property="Padding" Value="15,0"/>
      <Setter Property="Height" Value="56"/>
      <Setter Property="CaretBrush" Value="#000000"/>
      <Setter Property="SelectionBrush" Value="#888888"/>
      <Setter Property="VerticalContentAlignment" Value="Center"/>
      <Setter Property="SpellCheck.IsEnabled" Value="False"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="TextBox">
            <Grid>
              <Border x:Name="Box" Background="White" CornerRadius="10" BorderThickness="1.25" BorderBrush="#B7B7B6">
                <ScrollViewer x:Name="PART_ContentHost" Focusable="False" VerticalScrollBarVisibility="Hidden" HorizontalScrollBarVisibility="Hidden"/>
              </Border>
              <Border Style="{StaticResource HoverWash}" CornerRadius="10" BorderBrush="#9B222222" BorderThickness="1.25"/>
              <Border x:Name="FocusedBox" Opacity="0" IsHitTestVisible="False" BorderThickness="1.6" BorderBrush="#141414" CornerRadius="10">
                <Border.Effect><DropShadowEffect BlurRadius="7" ShadowDepth="0" Color="#333333" Opacity="0.25"/></Border.Effect>
              </Border>
            </Grid>
            <ControlTemplate.Triggers>
              <Trigger Property="IsKeyboardFocused" Value="True">
                <Trigger.EnterActions>
                  <BeginStoryboard><Storyboard>
                    <DoubleAnimation Storyboard.TargetName="FocusedBox" Storyboard.TargetProperty="Opacity" To="1" Duration="0:0:0.13"/>
                  </Storyboard></BeginStoryboard>
                </Trigger.EnterActions>
                <Trigger.ExitActions>
                  <BeginStoryboard><Storyboard>
                    <DoubleAnimation Storyboard.TargetName="FocusedBox" Storyboard.TargetProperty="Opacity" To="0" Duration="0:0:0.16"/>
                  </Storyboard></BeginStoryboard>
                </Trigger.ExitActions>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>
  <Grid x:Name="Root" Background="White">
    <Grid.RowDefinitions><RowDefinition Height="62"/><RowDefinition Height="*"/></Grid.RowDefinitions>
    <Grid Background="#FDFAF5">
      <Grid Width="237" Height="62" Margin="22,0,0,0" HorizontalAlignment="Left" ClipToBounds="True">
        <Image x:Name="Brand" AutomationProperties.Name="Untied Type" IsHitTestVisible="False"
               RenderOptions.BitmapScalingMode="HighQuality" Width="267" Height="89" Margin="-15,-13,-15,-14"/>
      </Grid>
      <StackPanel Orientation="Horizontal" HorizontalAlignment="Right" VerticalAlignment="Center" Margin="0,0,6,0"
                  WindowChrome.IsHitTestVisibleInChrome="True">
        <Button x:Name="Minimize" Width="48" Height="40" IsTabStop="False" AutomationProperties.Name="Minimize" ToolTip="Minimize">
          <Path Data="M0,1 H15" Stroke="#151515" StrokeThickness="1.8" />
        </Button>
        <Button x:Name="CloseWindow" Width="48" Height="40" IsTabStop="False" AutomationProperties.Name="Close" ToolTip="Close">
          <Path Data="M1,1 L13,13 M1,13 L13,1" Stroke="#151515" StrokeThickness="1.8" StrokeStartLineCap="Round" StrokeEndLineCap="Round"/>
        </Button>
      </StackPanel>
    </Grid>
    <ScrollViewer Grid.Row="1" VerticalScrollBarVisibility="Auto" HorizontalScrollBarVisibility="Disabled" Focusable="False">
      <StackPanel>
        <Border Background="{StaticResource Mist}" Padding="23,0,23,0">
          <Grid>
            <Grid.RowDefinitions><RowDefinition Height="56"/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
            <StackPanel Orientation="Horizontal" VerticalAlignment="Center">
              <Grid Width="35" Height="23" Margin="0,0,16,0">
                <Border CornerRadius="4" BorderBrush="#151515" BorderThickness="1.8"/>
                <Path Stroke="#151515" StrokeThickness="2.4" StrokeStartLineCap="Round" StrokeEndLineCap="Round"
                      Data="M6,6 h0.4 M11.6,6 h0.4 M17.2,6 h0.4 M22.8,6 h0.4 M28.4,6 h0.4 M6,11 h0.4 M11.6,11 h0.4 M17.2,11 h0.4 M22.8,11 h0.4 M28.4,11 h0.4 M11,16.3 H24"/>
              </Grid>
              <TextBlock Text="Background autocorrect" FontSize="18" FontWeight="SemiBold" VerticalAlignment="Center"/>
            </StackPanel>
            <StackPanel Orientation="Horizontal" HorizontalAlignment="Right" VerticalAlignment="Center" Margin="0,0,6,0">
              <TextBlock x:Name="SwitchText" VerticalAlignment="Center" Margin="0,0,12,1"
                         FontSize="16" Foreground="#343434" FontWeight="SemiBold"/>
              <ToggleButton x:Name="Autocorrect" Width="54" Height="30" Cursor="Hand" FocusVisualStyle="{StaticResource PillFocus}"
                            AutomationProperties.Name="Background autocorrect" TabIndex="0">
                <ToggleButton.Template>
                  <ControlTemplate TargetType="ToggleButton">
                    <Grid x:Name="SwitchSurface">
                      <VisualStateManager.VisualStateGroups>
                        <VisualStateGroup x:Name="CheckStates">
                          <VisualStateGroup.Transitions>
                            <VisualTransition GeneratedDuration="0:0:0.24">
                              <VisualTransition.GeneratedEasingFunction><SineEase EasingMode="EaseInOut"/></VisualTransition.GeneratedEasingFunction>
                            </VisualTransition>
                          </VisualStateGroup.Transitions>
                          <VisualState x:Name="Unchecked">
                            <Storyboard>
                              <DoubleAnimation Storyboard.TargetName="Knob" Storyboard.TargetProperty="(UIElement.RenderTransform).(TranslateTransform.X)" To="0" Duration="0"/>
                              <DoubleAnimation Storyboard.TargetName="ActiveTrack" Storyboard.TargetProperty="Opacity" To="0" Duration="0"/>
                            </Storyboard>
                          </VisualState>
                          <VisualState x:Name="Checked">
                            <Storyboard>
                              <DoubleAnimation Storyboard.TargetName="Knob" Storyboard.TargetProperty="(UIElement.RenderTransform).(TranslateTransform.X)" To="24" Duration="0"/>
                              <DoubleAnimation Storyboard.TargetName="ActiveTrack" Storyboard.TargetProperty="Opacity" To="1" Duration="0"/>
                            </Storyboard>
                          </VisualState>
                        </VisualStateGroup>
                      </VisualStateManager.VisualStateGroups>
                      <!-- Only the rounded track receives pointer hits. -->
                      <Rectangle x:Name="Track" RadiusX="15" RadiusY="15" Fill="#FF3038"/>
                      <Border x:Name="ActiveTrack" IsHitTestVisible="False" CornerRadius="15" Background="#00D65F" Opacity="0"/>
                      <Border x:Name="SwitchTint" Style="{StaticResource HoverWash}" CornerRadius="15" Background="#10000000"/>
                      <Ellipse x:Name="Knob" Fill="White" IsHitTestVisible="False" Width="24" Height="24"
                               Margin="3,0,0,0" HorizontalAlignment="Left" VerticalAlignment="Center">
                        <Ellipse.RenderTransform><TranslateTransform/></Ellipse.RenderTransform>
                        <Ellipse.Effect><DropShadowEffect Color="#080808" BlurRadius="4" ShadowDepth="1" Direction="270" Opacity="0.23"/></Ellipse.Effect>
                      </Ellipse>
                    </Grid>
                    <ControlTemplate.Triggers>
                      <Trigger Property="IsPressed" Value="True">
                        <Setter TargetName="SwitchTint" Property="Background" Value="#20000000"/>
                      </Trigger>
                      <Trigger Property="IsEnabled" Value="False"><Setter TargetName="SwitchSurface" Property="Opacity" Value="0.6"/></Trigger>
                    </ControlTemplate.Triggers>
                  </ControlTemplate>
                </ToggleButton.Template>
              </ToggleButton>
            </StackPanel>
            <TextBlock Grid.Row="1" x:Name="SetupNote" FontSize="14" TextWrapping="Wrap" Foreground="#595959" Margin="0,-4,0,12" Visibility="Collapsed"/>
          </Grid>
        </Border>
        <StackPanel Margin="22,16,22,0">
          <Grid Height="42">
            <TextBlock x:Name="Heading" Text="Add a correction" FontSize="28" FontWeight="Bold" VerticalAlignment="Center"/>
            <StackPanel x:Name="EditActions" HorizontalAlignment="Right" Orientation="Horizontal" Visibility="Collapsed">
              <Button x:Name="Remove" Foreground="#A3263C" FontSize="16" TabIndex="5" Content="Delete" Padding="10,4"/>
              <Button x:Name="CancelEdit" Foreground="#111111" FontSize="16" TabIndex="6" Content="Cancel" Padding="10,4"/>
            </StackPanel>
          </Grid>
          <Grid>
            <StackPanel x:Name="Compose">
              <Grid x:Name="Editor" Margin="0,14,0,0">
                <Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition Width="45"/><ColumnDefinition/></Grid.ColumnDefinitions>
                <Grid.RowDefinitions><RowDefinition Height="Auto"/><RowDefinition Height="Auto"/></Grid.RowDefinitions>
                <TextBlock Text="I type" FontSize="19" FontWeight="SemiBold" Margin="0,0,0,9"/>
                <TextBlock Grid.Column="2" Text="Change to" FontSize="19" FontWeight="SemiBold" Margin="0,0,0,9"/>
                <TextBox x:Name="FromBox" Grid.Row="1" TabIndex="1" AutomationProperties.Name="I type"/>
                <Path Grid.Row="1" Grid.Column="1" Style="{StaticResource ArrowStyle}"/>
                <TextBox x:Name="ToBox" Grid.Row="1" Grid.Column="2" TabIndex="2" AutomationProperties.Name="Change to"/>
              </Grid>
              <Grid x:Name="Actions" Margin="0,24,0,0" Height="50">
                <Grid.ColumnDefinitions><ColumnDefinition Width="1.34*"/><ColumnDefinition Width="13"/><ColumnDefinition/></Grid.ColumnDefinitions>
                <Button x:Name="Save" Background="{StaticResource Ink}" Foreground="White" FontSize="19" FontWeight="SemiBold"
                    TabIndex="3" AutomationProperties.Name="Save correction">
                  <StackPanel Orientation="Horizontal">
                    <Path x:Name="Plus" Data="M1,10 H19 M10,1 V19" Stroke="White" StrokeThickness="2.4" StrokeStartLineCap="Round"
                      StrokeEndLineCap="Round" Margin="0,0,15,0" VerticalAlignment="Center"/>
                    <TextBlock x:Name="SaveText" Text="Save correction"/>
                  </StackPanel>
                </Button>
                <Button x:Name="Keep" Grid.Column="2" Content="Keep spelling" TabIndex="4" Background="White"
                    BorderBrush="#B7B7B6" BorderThickness="1.25" FontSize="18.5" AutomationProperties.HelpText="Leave the word in I type unchanged"/>
              </Grid>
            </StackPanel>
            <Border x:Name="DeletePanel" Visibility="Collapsed" CornerRadius="11" Background="#FFF3F5" Padding="18" Margin="0,14,0,0">
              <StackPanel VerticalAlignment="Center">
                <TextBlock x:Name="DeleteQuestion" Foreground="#882034" FontWeight="SemiBold" TextWrapping="Wrap"/>
                <Grid Margin="0,19,0,0" Height="46">
                  <Grid.ColumnDefinitions><ColumnDefinition/><ColumnDefinition Width="10"/><ColumnDefinition/></Grid.ColumnDefinitions>
                  <Button x:Name="CancelDelete" Content="Cancel" TabIndex="7" Foreground="#111111" Background="White" BorderBrush="#D6D6D6" BorderThickness="1"/>
                  <Button x:Name="ConfirmDelete" Grid.Column="2" Content="Delete word" Background="#A0203B" Foreground="White" TabIndex="8"/>
                </Grid>
              </StackPanel>
            </Border>
          </Grid>
          <Grid MinHeight="34">
            <TextBlock x:Name="Status" Visibility="Collapsed" TextWrapping="Wrap" FontSize="14.5" Margin="0,4"
                       VerticalAlignment="Center" AutomationProperties.LiveSetting="Polite"/>
          </Grid>
        </StackPanel>
        <Border x:Name="SavedCard" CornerRadius="12" BorderBrush="#D6D6D5" BorderThickness="1" Margin="14,0,14,16" Background="White">
          <StackPanel>
            <Button x:Name="Toggle" Height="51" TabIndex="9" Padding="20,0" HorizontalContentAlignment="Stretch"
                    VerticalContentAlignment="Center">
              <Button.Background><SolidColorBrush Color="#F4F4F3"/></Button.Background>
              <Grid>
                <StackPanel Orientation="Horizontal" VerticalAlignment="Center">
                  <TextBlock Text="Saved words" FontSize="20" FontWeight="SemiBold" VerticalAlignment="Center"/>
                  <Border Background="#DFDFDD" CornerRadius="13" MinWidth="32" Padding="9,1" Margin="11,0,0,0">
                    <TextBlock x:Name="WordCount" Text="0" FontSize="17" FontWeight="SemiBold" Foreground="#171717" HorizontalAlignment="Center"/>
                  </Border>
                </StackPanel>
                <Path x:Name="Chevron" HorizontalAlignment="Right" VerticalAlignment="Center" RenderTransformOrigin="0.5,0.5"
                      Stroke="#131313" StrokeThickness="2.3" StrokeLineJoin="Round" StrokeStartLineCap="Round" StrokeEndLineCap="Round"
                      Data="M1,2 L9,10 17,2">
                  <Path.RenderTransform><RotateTransform/></Path.RenderTransform>
                </Path>
              </Grid>
            </Button>
            <Border x:Name="Reveal" MaxHeight="0" ClipToBounds="True">
              <StackPanel x:Name="SavedContent" Visibility="Collapsed" VerticalAlignment="Top">
                <TextBlock x:Name="Empty" Foreground="#515151" FontSize="16" Margin="18,16,18,8" TextWrapping="Wrap"
                         Text="Your corrections and kept spellings will appear here."/>
                <ListBox x:Name="WordsList" BorderThickness="0" Margin="10,0,10,0" Background="Transparent" MaxHeight="210"
                       ScrollViewer.HorizontalScrollBarVisibility="Disabled" ScrollViewer.VerticalScrollBarVisibility="Auto"
                       VirtualizingPanel.IsVirtualizing="True" VirtualizingPanel.VirtualizationMode="Recycling"
                       ScrollViewer.CanContentScroll="True" VirtualizingPanel.ScrollUnit="Pixel" HorizontalContentAlignment="Stretch" TabIndex="10"
                       AutomationProperties.Name="Saved words" KeyboardNavigation.TabNavigation="Once" IsTextSearchEnabled="True" TextSearch.TextPath="Word">
                  <ListBox.ItemContainerStyle>
                    <Style TargetType="ListBoxItem">
                      <Setter Property="AutomationProperties.Name" Value="{Binding Description}"/>
                      <Setter Property="ToolTip" Value="{Binding Description}"/>
                      <Setter Property="ToolTipService.InitialShowDelay" Value="1250"/>
                      <Setter Property="Cursor" Value="Hand"/>
                      <Setter Property="Template">
                        <Setter.Value>
                          <ControlTemplate TargetType="ListBoxItem">
                            <Border BorderBrush="#E5E5E5" BorderThickness="0,0,0,1" Height="51">
                              <Grid>
                                <Border x:Name="Row" Background="Transparent" CornerRadius="8" BorderThickness="1"/>
                                <Border Style="{StaticResource HoverWash}" Background="#0E000000" CornerRadius="8"/>
                                <ContentPresenter Margin="13,0" VerticalAlignment="Center"/>
                              </Grid>
                            </Border>
                            <ControlTemplate.Triggers>
                              <Trigger Property="IsSelected" Value="True"><Setter TargetName="Row" Property="Background" Value="#EEEEED"/></Trigger>
                              <Trigger Property="IsKeyboardFocusWithin" Value="True"><Setter TargetName="Row" Property="BorderBrush" Value="#141414"/></Trigger>
                            </ControlTemplate.Triggers>
                          </ControlTemplate>
                        </Setter.Value>
                      </Setter>
                    </Style>
                  </ListBox.ItemContainerStyle>
                  <ListBox.ItemTemplate>
                    <DataTemplate>
                      <Grid>
                        <Grid.ColumnDefinitions>
                          <ColumnDefinition/><ColumnDefinition Width="46"/><ColumnDefinition/><ColumnDefinition Width="32"/>
                        </Grid.ColumnDefinitions>
                        <TextBlock Text="{Binding Word}" FontSize="20" FontWeight="Medium" Foreground="#555555" TextTrimming="CharacterEllipsis" VerticalAlignment="Center"/>
                        <Path Grid.Column="1" Style="{StaticResource ArrowStyle}"/>
                        <TextBlock Grid.Column="2" Text="{Binding Display}" Margin="12,0,0,0" FontSize="20" FontWeight="SemiBold" TextTrimming="CharacterEllipsis" VerticalAlignment="Center"/>
                        <Path Grid.Column="3" HorizontalAlignment="Right" VerticalAlignment="Center" Stroke="#565656" StrokeThickness="1.55" StrokeLineJoin="Round"
                            Data="M1,19 L2,14 14,2 Q16,0 18,2 L19,3 Q21,5 19,7 L7,19 1,20 Z M12,4 L17,9"/>
                      </Grid>
                    </DataTemplate>
                  </ListBox.ItemTemplate>
                </ListBox>
                <Button x:Name="Import" HorizontalAlignment="Center" Content="Import word backup" FontSize="14" Margin="0,2,0,3" Height="31"
                      Foreground="#3C3C3C" TabIndex="11"/>
              </StackPanel>
            </Border>
          </StackPanel>
        </Border>
      </StackPanel>
    </ScrollViewer>
  </Grid>
</Window>
'@
# Respect Windows' animation preference, including for template hover effects.
$animate = [Windows.SystemParameters]::ClientAreaAnimation -and ![Windows.SystemParameters]::HighContrast
if (!$animate) { $layout = $layout -replace 'Duration="0:0:0\.\d+"','Duration="0"' }
$form = [Windows.Markup.XamlReader]::Parse($layout)
# Read each image from the same local stream whose contents we verify.
function Read-BrandImage([string]$FileName,[string]$ExpectedHash) {
    $path = Join-Path $PSScriptRoot $FileName
    if ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) { throw 'The branding file is redirected.' }
    $stream = [IO.File]::OpenRead($path)
    try {
        if ($stream.Length -gt 2MB -or (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ne $ExpectedHash) {
            throw "The Untied Type image failed its integrity check: $FileName"
        }
        $stream.Position = 0
        $image = [Windows.Media.Imaging.BitmapFrame]::Create($stream, 'PreservePixelFormat', 'OnLoad')
        $image.Freeze()
        return $image
    } finally { $stream.Dispose() }
}
$form.Icon = Read-BrandImage 'flowwrite.ico' 'B329798BE8A84CB90F2C8D69D6DD68CC5B684BF58C51EA6A744D528A84FF854B'
$form.FindName('Brand').Source = Read-BrandImage 'wordmark.png' '1DE468A8B25BDF7A04A08E2B9A09ABEB399590834F329A0B6CAA32B9699516CA'
$form.MaxHeight = [Windows.SystemParameters]::WorkArea.Height - 12
$ui = @{}
foreach ($name in [regex]::Matches($layout,'x:Name="([A-Za-z]+)"')) {
    $control = $form.FindName($name.Groups[1].Value)
    if ($control) { $ui[$control.Name] = $control }
}
$state = @{ Editing = $null; Expanded = $false; Started = $false }

function Set-Status([string]$Text = '', [bool]$ErrorState = $false) {
    $ui.Status.Text = $Text
    $ui.Status.Foreground = if ($ErrorState) { '#A0203B' } else { '#343434' }
    $ui.Status.Visibility = if ($Text) { 'Visible' } else { 'Collapsed' }
}

function Update-SavedWordsToggle {
    $count = $ui.WordsList.Items.Count
    $ui.WordCount.Text = [string]$count
    $action = if ($state.Expanded) { 'Hide' } else { 'Show' }
    [Windows.Automation.AutomationProperties]::SetName($ui.Toggle,"$action saved words ($count)")
    $ui.Empty.Visibility = if ($count) { 'Collapsed' } else { 'Visible' }
    $open = $state.Expanded
    if ($state.Showing -eq $open) { return }
    $state.Showing = $open
    $panel = $ui.SavedContent
    $panel.IsHitTestVisible = $open
    [Windows.Input.KeyboardNavigation]::SetTabNavigation($panel,$(if ($open) { 'Continue' } else { 'None' }))
    if ($open) { $panel.Visibility = 'Visible' }
    $rotation = $ui.Chevron.RenderTransform
    $angle = if ($open) { 180.0 } else { 0.0 }
    $viewport = $ui.Reveal
    $startHeight = $viewport.ActualHeight
    $limit = if ($open) { 360.0 } else { 0.0 }

    if ($animate -and $state.Started) {
        # Start from what is visible, even if a previous click is still in flight.
        $panel.Measure([Windows.Size]::new(480, [double]::PositiveInfinity))
        $endHeight = if ($open) { $panel.DesiredSize.Height } else { 0.0 }
        $time = [TimeSpan]::FromMilliseconds(210)
        $ease = [Windows.Media.Animation.SineEase]::new()
        $ease.EasingMode = 'EaseInOut'
        $turn = [Windows.Media.Animation.DoubleAnimation]::new($rotation.Angle,$angle,$time)
        $turn.EasingFunction = $ease
        $turn.FillBehavior = 'Stop'
        $rotation.BeginAnimation([Windows.Media.RotateTransform]::AngleProperty,$turn)
        $change = [Windows.Media.Animation.DoubleAnimation]::new($startHeight,$endHeight,$time)
        $change.EasingFunction = $ease
        $change.FillBehavior = 'Stop'
        if (!$open) {
            $change.Add_Completed({ if (!$state.Expanded) { $ui.SavedContent.Visibility = 'Collapsed' } })
        }
        $viewport.BeginAnimation([Windows.FrameworkElement]::MaxHeightProperty,$change)
    } elseif (!$open) {
        $panel.Visibility = 'Collapsed'
    }
    $rotation.Angle = $angle
    $viewport.MaxHeight = $limit
}

function Show-Words($Words) {
    $rows = [Collections.Generic.List[object]]::new()
    $all = @($Words.Pairs.PSBase.Keys) + @($Words.Keep.PSBase.Keys)
    foreach ($word in ($all | Sort-Object -Unique)) {
        $replacement = if ($Words.Keep.ContainsKey($word)) { '' } else { $Words.Pairs[$word] }
        $display = if ($replacement) { $replacement } else { 'Keep spelling' }
        $rows.Add([pscustomobject]@{
            Word = $word
            Replacement = $replacement
            Display = $display
            Description = "Edit $word - $display"
        })
    }
    $ui.WordsList.ItemsSource = $rows
    Update-SavedWordsToggle
}

function Sync-SavedWords {
    try { Show-Words (Read-FlowwriteWords $profilePath) }
    catch { Set-Status $_.Exception.Message $true }
}

function Set-DeletePrompt([bool]$Confirm) {
    $ui.Heading.Text = if ($Confirm) { 'Delete word' } elseif ($state.Editing) { 'Edit correction' } else { 'Add a correction' }
    $ui.DeletePanel.Visibility = if ($Confirm) { 'Visible' } else { 'Collapsed' }
    $ui.Compose.Visibility = if ($Confirm) { 'Hidden' } else { 'Visible' }
    $ui.EditActions.Visibility = if ($state.Editing -and !$Confirm) { 'Visible' } else { 'Collapsed' }
    $ui.SavedCard.IsEnabled = !$Confirm
    if ($Confirm) {
        $ui.DeleteQuestion.Text = "Delete '$($state.Editing.Word)' from Saved words?"
        Set-Status
        [void]$ui.CancelDelete.Focus()
    }
}

function Set-Editor($Entry = $null) {
    $state.Editing = $Entry
    Set-DeletePrompt $false
    Set-Status
    $ui.SaveText.Text = if ($Entry) { 'Save changes' } else { 'Save correction' }
    [Windows.Automation.AutomationProperties]::SetName($ui.Save,$ui.SaveText.Text)
    $ui.Plus.Visibility = if ($Entry) { 'Collapsed' } else { 'Visible' }
    $ui.FromBox.Text = [string]$Entry.Word
    $ui.ToBox.Text = [string]$Entry.Replacement
    if ($Entry) {
        $ui.WordsList.SelectedItem = $Entry
        [void]$ui.ToBox.Focus()
        $ui.ToBox.SelectAll()
    } else {
        $ui.WordsList.SelectedIndex = -1
        [void]$ui.FromBox.Focus()
    }
}

function Save-Word([string]$Action) {
    $entry = $state.Editing
    try {
        $request = @{ Action=$Action; Path=$profilePath; From=$ui.FromBox.Text; To=$ui.ToBox.Text }
        if ($entry) {
            $request.OriginalWord = $entry.Word
            $request.OriginalReplacement = $entry.Replacement
        } else { $request.NewOnly = $true }
        if ($Action -eq 'Remove') {
            if (!$entry -or !$ui.DeletePanel.IsVisible) { return }
            $request.From = $entry.Word
        } elseif ([string]::IsNullOrWhiteSpace($request.From)) {
            [void]$ui.FromBox.Focus()
            throw 'Enter a word in I type.'
        } elseif ($Action -eq 'Save' -and [string]::IsNullOrWhiteSpace($request.To)) {
            [void]$ui.ToBox.Focus()
            throw 'Enter a correction or choose Keep spelling.'
        }
        if ($Action -ne 'Remove' -and ($request.From.Trim().Length -gt 40 -or
            ($Action -eq 'Save' -and $request.To.Trim().Length -gt 40))) {
            throw 'Each word can have up to 40 letters.'
        }
        $words = Update-FlowwriteWords @request
        Show-AutocorrectState
        $state.Expanded = $true
        Show-Words $words
        Set-Editor
        if ($Action -eq 'Remove') {
            Set-Status 'Word deleted.'
        } else {
            $key = ConvertTo-FlowwriteWord $request.From
            foreach ($row in $ui.WordsList.Items) {
                if ($row.Word -ceq $key) { $ui.WordsList.ScrollIntoView($row); break }
            }
            if ($Action -eq 'Keep') { Set-Status 'Spelling saved. Untied Type will leave it alone.' }
            elseif ($entry) { Set-Status 'Changes saved.' }
            else { Set-Status 'Correction saved.' }
        }
    } catch {
        $reason = $_.Exception.Message
        Set-DeletePrompt $false
        Sync-SavedWords
        Set-Status $reason $true
    }
}

function Import-Words([string]$Path) {
    try {
        $words = Update-FlowwriteWords -Action Import -BackupPath $Path -Path $profilePath
        Show-AutocorrectState
        Show-Words $words
        Set-Status 'Backup imported. Your existing choices were kept.'
    } catch { Set-Status 'Could not import this backup. Choose a valid word backup JSON file.' $true }
}

# Prefer the keyboard when installed. Never run two replacement engines.
function Test-FlowwriteRegistration {
    if ($SelfTest) { return $script:testRegistered }
    $path = 'HKCU:\Software\Classes\CLSID\{BDBC1345-511F-4DAA-9024-66E9468C2111}\InprocServer32'
    if (!(Test-Path -LiteralPath $path)) { return $false }
    $entry = Get-Item -LiteralPath $path
    try {
        $dll = $entry.GetValue('', $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        if ($dll -isnot [string] -or $dll -notmatch '^[A-Za-z]:\\.*\\Flowwrite\.dll$') { return $false }
        try {
            # Only inspect local, non-redirected paths. Do not load the DLL.
            if ([IO.Path]::GetFullPath($dll) -ine $dll) { return $false }
            Assert-FlowwriteLocalPath $dll
            return [IO.File]::Exists($dll)
        } catch { return $false }
    } finally { $entry.Dispose() }
}
function Show-AutocorrectState {
    try {
        $registered = Test-FlowwriteRegistration
        $folder = if ($SelfTest) { Join-Path $testFolder 'spelling' } else { Get-FlowwriteWindowsFolder }
        $enabled = Sync-FlowwriteWindowsList -Folder $folder -ProfilePath $profilePath -KeyPath $settingsKey -Registered:$registered
        $ui.Autocorrect.IsChecked = $enabled
        $ui.Autocorrect.IsEnabled = $true
        $ui.SwitchText.Text = if (!$enabled) { 'Off' } else { 'On' }
        $ui.SetupNote.Text = if (!$registered) {
            if ($enabled) { 'Works in apps with Windows autocorrect, even when closed.' }
            else { 'Turn on to share your fixes with Windows autocorrect.' }
        } elseif ($enabled) {
            'Select Untied Type as your keyboard to correct spelling in supported apps.'
        } else { 'Autocorrect stays off when you close this window.' }
        $ui.SetupNote.Visibility = if (!$registered) { 'Visible' } else { 'Collapsed' }
    } catch {
        # A previous list may still be active. Keep the switch usable so that
        # a broken personal profile never prevents turning corrections off.
        try { $ui.Autocorrect.IsChecked = Read-FlowwriteAutocorrect -KeyPath $settingsKey }
        catch { $ui.Autocorrect.IsChecked = $false }
        $ui.SwitchText.Text = 'Check setup'
        $ui.SetupNote.Text = 'Windows could not update the list. Previous fixes may still apply.'
        $ui.SetupNote.Visibility = 'Visible'
    }
    [Windows.Automation.AutomationProperties]::SetHelpText($ui.Autocorrect,$ui.SetupNote.Text)
}

$ui.Autocorrect.Add_Click({
    try { Set-FlowwriteAutocorrect -Enabled $ui.Autocorrect.IsChecked -KeyPath $settingsKey }
    catch { Set-Status 'Could not change autocorrect. Please try again.' $true }
    Show-AutocorrectState
})
$ui.Minimize.Add_Click({ $form.WindowState = 'Minimized' })
$ui.CloseWindow.Add_Click({ $form.Close() })
$ui.Toggle.Add_Click({
    $state.Expanded = !$state.Expanded
    if ($state.Expanded) { Sync-SavedWords }
    Update-SavedWordsToggle
})
$ui.Save.Add_Click({ Save-Word 'Save' })
$ui.Keep.Add_Click({ Save-Word 'Keep' })
$ui.CancelEdit.Add_Click({ Set-Editor })
$ui.Remove.Add_Click({ Set-DeletePrompt $true })
$ui.CancelDelete.Add_Click({ Set-DeletePrompt $false; [void]$ui.ToBox.Focus() })
$ui.ConfirmDelete.Add_Click({ Save-Word 'Remove' })
$ui.Import.Add_Click({
    $picker = [Microsoft.Win32.OpenFileDialog]::new()
    $picker.Title = 'Open a word backup'
    $picker.Filter = 'Untied Type word backup (*.json)|*.json'
    $picker.CheckFileExists = $true
    if ($picker.ShowDialog($form)) { Import-Words $picker.FileName }
})
$ui.WordsList.Add_PreviewMouseLeftButtonDown({
    param($sender,$eventArgs)
    $row = [Windows.Controls.ItemsControl]::ContainerFromElement($sender,$eventArgs.OriginalSource)
    if ($row -is [Windows.Controls.ListBoxItem]) {
        $eventArgs.Handled = $true
        Set-Editor $row.Content
    }
})
$ui.WordsList.Add_PreviewKeyDown({
    param($sender,$eventArgs)
    if ($sender.SelectedItem -and $eventArgs.Key -in 'Return','Space','Delete','F2') {
        $eventArgs.Handled = $true
        Set-Editor $sender.SelectedItem
        if ($eventArgs.Key -eq 'Delete') { Set-DeletePrompt $true }
    }
})
foreach ($box in @($ui.FromBox,$ui.ToBox)) {
    $box.Add_TextChanged({
        if ($ui.Status.IsVisible) { Set-Status }
    })
}
$ui.Editor.Add_PreviewKeyDown({
    param($sender,$eventArgs)
    if ($eventArgs.Key -eq 'Return') {
        $eventArgs.Handled = $true
        if ($ui.FromBox.IsKeyboardFocused -and !$ui.ToBox.Text) { [void]$ui.ToBox.Focus() }
        else { Save-Word 'Save' }
    }
})
$form.Add_PreviewKeyDown({
    param($sender,$eventArgs)
    if ($eventArgs.Key -eq 'Escape' -and $state.Editing) {
        $eventArgs.Handled = $true
        if ($ui.DeletePanel.IsVisible) { Set-DeletePrompt $false; [void]$ui.ToBox.Focus() }
        else { Set-Editor }
    }
})
$form.Add_Activated({
    if ($state.Started) { Show-AutocorrectState; Sync-SavedWords }
})
# Keep the entire card accessible when expanding near the bottom of the display.
$form.Add_SizeChanged({
    if ($SelfTest -or !$state.Started -or $form.WindowState -ne 'Normal') { return }
    $work = [Windows.SystemParameters]::WorkArea
    if ($form.Top -ge $work.Top -and $form.Top -lt $work.Bottom -and $form.Top + $form.ActualHeight -gt $work.Bottom) {
        $form.Top = [Math]::Max($work.Top, $work.Bottom - $form.ActualHeight - 6)
    }
})

# Exercise the real controls and storage using only the isolated self-test paths.
function Wait-TestTransition([int]$Milliseconds = 340) {
    if (!$SelfTest) { return }
    # A zero-duration storyboard still needs a render tick to apply.
    if (!$animate) { $Milliseconds = 60 }
    # Keep WPF's renderer ticking. Sleeping here would freeze the animation.
    $testFrame = [Windows.Threading.DispatcherFrame]::new()
    $timer = [Windows.Threading.DispatcherTimer]::new([Windows.Threading.DispatcherPriority]::Normal)
    $timer.Interval = [TimeSpan]::FromMilliseconds($Milliseconds)
    $timer.Add_Tick({ $timer.Stop(); $testFrame.Continue = $false })
    $timer.Start()
    try { [Windows.Threading.Dispatcher]::PushFrame($testFrame) }
    finally { $timer.Stop() }
}

function Test-SwitchMotion {
    $switch = $ui.Autocorrect
    $label = $ui.SwitchText
    $height = $form.ActualHeight
    $position = $switch.TranslatePoint([Windows.Point]::new(0,0),$ui.Root)
    $labelPoint = $label.TranslatePoint([Windows.Point]::new(4,8),$ui.Root)
    $track = $switch.Template.FindName('Track',$switch)
    $knob = $switch.Template.FindName('Knob',$switch)
    $active = $switch.Template.FindName('ActiveTrack',$switch)
    if ($active.Background.Color.ToString() -ne '#FF00D65F' -or $track.Fill.Color.ToString() -ne '#FFFF3038') {
        throw 'The autocorrect switch must be green when on and red when off.'
    }
    if ($ui.Root.InputHitTest($labelPoint) -ne $label -or $switch.ActualWidth -gt 55 -or
        $switch.InputHitTest([Windows.Point]::new(27,15)) -ne $track -or
        $switch.InputHitTest([Windows.Point]::new(1,1)) -eq $track) {
        throw 'Only the rounded switch should receive pointer input.'
    }
    Invoke-TestClick $switch
    Wait-TestTransition 105
    $x = $knob.RenderTransform.X
    if (!$animate -and ($x -ne 0 -or $active.Opacity -ne 0)) { throw 'The switch moved with reduced motion enabled.' }
    if ($animate -and ($x -le 0 -or $x -ge 24 -or $active.Opacity -le 0 -or $active.Opacity -ge 1)) {
        throw "The thumb and track did not glide together. X=$x, opacity=$($active.Opacity)"
    }
    Invoke-TestClick $switch
    Wait-TestTransition
    if ($knob.RenderTransform.X -ne 24 -or $active.Opacity -ne 1 -or !$switch.IsChecked) {
        throw 'A second click during motion did not restore the on state.'
    }
    Invoke-TestClick $switch
    Wait-TestTransition
    if ($knob.RenderTransform.X -ne 0 -or $active.Opacity -ne 0 -or $switch.IsChecked) {
        throw 'The switch did not settle into the off state.'
    }
    $end = $switch.TranslatePoint([Windows.Point]::new(0,0),$ui.Root)
    if ([Math]::Abs($form.ActualHeight - $height) -gt 0.01 -or [Math]::Abs($position.X - $end.X) -gt 0.01 -or [Math]::Abs($position.Y - $end.Y) -gt 0.01) {
        throw 'Switching changed the window size or moved the track.'
    }
}

function Invoke-TestClick($Control, [switch]$DuringMotion) {
    if (!$SelfTest -or !$Control.IsVisible -or !$Control.IsEnabled) { throw "Cannot click $($Control.Name)." }
    if ($Control -is [Windows.Controls.Primitives.ToggleButton]) { $Control.IsChecked = !$Control.IsChecked }
    $Control.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
    $form.UpdateLayout()
    if ($Control -eq $ui.Toggle -and !$DuringMotion) { Wait-TestTransition }
}

function Export-TestPreview([string]$Name) {
    if (!$SelfTest) { return }
    $form.UpdateLayout()
    $root = $ui.Root
    $bitmap = [Windows.Media.Imaging.RenderTargetBitmap]::new([int]($root.ActualWidth * 1.5),[int]($root.ActualHeight * 1.5),144,144,[Windows.Media.PixelFormats]::Pbgra32)
    $bitmap.Render($root)
    $encoder = [Windows.Media.Imaging.PngBitmapEncoder]::new()
    $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
    $stream = [IO.File]::Create((Join-Path $testFolder $Name))
    try { $encoder.Save($stream) } finally { $stream.Dispose() }
}

function Invoke-TestPencil([string]$Word) {
    $row = $ui.WordsList.Items | Where-Object { $_.Word -ceq $Word } | Select-Object -First 1
    if (!$SelfTest -or !$row) { throw 'Test word not found.' }
    $ui.WordsList.ScrollIntoView($row)
    $form.UpdateLayout()
    $item = $ui.WordsList.ItemContainerGenerator.ContainerFromItem($row)
    if (!$item) { throw 'The test row could not be displayed.' }
    $point = [Windows.Point]::new(($item.ActualWidth - 22), ($item.ActualHeight / 2))
    $target = $item.InputHitTest($point)
    $click = [Windows.Input.MouseButtonEventArgs]::new([Windows.Input.Mouse]::PrimaryDevice,0,'Left')
    $click.RoutedEvent = [Windows.Input.Mouse]::PreviewMouseDownEvent
    $target.RaiseEvent($click)
    $form.UpdateLayout()
    if ($ui.FromBox.Text -cne $Word -or !$ui.Remove.IsVisible) { throw 'The pencil did not open the correct word.' }
}

function Invoke-TestKey($Control,[Windows.Input.Key]$Key) {
    if (!$SelfTest) { return }
    $source = [Windows.PresentationSource]::FromVisual($Control)
    $press = [Windows.Input.KeyEventArgs]::new([Windows.Input.Keyboard]::PrimaryDevice,$source,0,$Key)
    $press.RoutedEvent = [Windows.Input.Keyboard]::PreviewKeyDownEvent
    $Control.RaiseEvent($press)
    $form.UpdateLayout()
    if (!$press.Handled) { throw "The $Key shortcut did not respond." }
}

function Test-WordManager {
    if (!$SelfTest) { return }
    if ([FlowwriteWindowIdentity]::Read() -ne 'Flowwrite.Desktop.Words' -or
        $form.Owner -or !$form.ShowInTaskbar -or !$form.Icon) { throw 'Window branding or taskbar identity is missing.' }
    if ($form.Title -cne 'Untied Type' -or !$ui.Brand.Source -or !$ui.Brand.IsVisible) { throw 'Missing Untied Type title or wordmark.' }
    if ($ui.SavedContent.IsVisible -or $state.Expanded) { throw 'An empty list should start collapsed.' }
    $testList = Join-Path $testFolder 'spelling\UntiedType-en-US.acl'
    if ($ui.Autocorrect.IsChecked -or $ui.SwitchText.Text -ne 'Off' -or [IO.File]::Exists($testList)) {
        throw 'A fresh installation must start with Windows corrections off.'
    }
    Invoke-TestClick $ui.Autocorrect
    Wait-TestTransition
    if (!$ui.Autocorrect.IsChecked -or $ui.SwitchText.Text -ne 'On' -or !$ui.SetupNote.IsVisible -or
        !$ui.SetupNote.Text.Contains('Windows autocorrect') -or ![IO.File]::Exists($testList) -or
        ![IO.File]::ReadAllLines($testList).Contains('thims|this')) {
        throw "Windows list setup failed. $($ui.SetupNote.Text)"
    }
    Assert-FlowwriteLocalPath $profilePath
    [void][IO.Directory]::CreateDirectory($testFolder)
    Export-TestPreview 'start.png'
    $startHeight = $form.ActualHeight
    Invoke-TestClick $ui.Save
    if ($state.Expanded -or $form.ActualHeight -ne $startHeight) { throw 'A field validation message shifted the window.' }
    Set-Status
    # Sample the actual render passes so slow machines can take extra time
    # without missing the middle of the transition on a fixed timer tick.
    $state.SawReveal = $false
    $sample = [Windows.SizeChangedEventHandler]{
        $angle = $ui.Chevron.RenderTransform.Angle
        if ($ui.Reveal.ActualHeight -gt 0 -and $angle -gt 0 -and $angle -lt 180) { $state.SawReveal = $true }
    }
    $ui.Reveal.Add_SizeChanged($sample)
    Wait-TestTransition 60
    try { Invoke-TestClick $ui.Toggle }
    finally { $ui.Reveal.Remove_SizeChanged($sample) }
    if ($animate -and !$state.SawReveal) { throw 'The list and its arrow did not open smoothly.' }
    Invoke-TestClick $ui.Toggle -DuringMotion
    Wait-TestTransition 75
    Invoke-TestClick $ui.Toggle
    if (!$ui.Empty.IsVisible -or !$ui.Import.IsVisible -or $ui.Reveal.ActualHeight -le 0) { throw 'Empty list or import action missing.' }
    Invoke-TestClick $ui.Toggle
    $collapsedHeight = $form.ActualHeight
    foreach ($pair in @('teh the','freind friend','yonug young')) {
        $ui.FromBox.Text, $ui.ToBox.Text = $pair.Split(' ')
        Invoke-TestClick $ui.Save
    }
    if ($ui.WordCount.Text -ne '3' -or !$ui.WordsList.IsVisible -or $ui.Empty.IsVisible) { throw "Save failed. $($ui.Status.Text)" }
    Set-Status
    $ui.FromBox.Text = 'aslo'
    $ui.ToBox.Text = 'also'
    Wait-TestTransition
    Export-TestPreview 'pending.png'
    Test-SwitchMotion
    Show-AutocorrectState
    if ($ui.Autocorrect.IsChecked -or $ui.SwitchText.Text -ne 'Off' -or (Read-FlowwriteAutocorrect -KeyPath $settingsKey)) { throw 'Pause failed.' }
    if ([IO.File]::Exists($testList)) { throw 'Pause left the Windows spelling list active.' }
    Export-TestPreview 'preview.png'
    Invoke-TestClick $ui.Save
    if ((Read-FlowwriteWords $profilePath).Pairs.aslo -ne 'also') { throw 'Correction did not persist.' }

    Invoke-TestPencil 'aslo'
    if ($ui.ToBox.Text -cne 'also') { throw 'Edit did not load the replacement.' }
    $ui.ToBox.Text = 'aloe'
    Invoke-TestClick $ui.CancelEdit
    if ($ui.FromBox.Text -or (Read-FlowwriteWords $profilePath).Pairs.aslo -ne 'also') { throw 'Cancel changed a word.' }
    Invoke-TestPencil 'aslo'
    $ui.ToBox.Text = 'aloe'
    Invoke-TestClick $ui.Save
    if ((Read-FlowwriteWords $profilePath).Pairs.aslo -ne 'aloe' -or $ui.WordCount.Text -ne '4') { throw 'Editing a word added a duplicate.' }
    Invoke-TestPencil 'aslo'
    $ui.FromBox.Text = 'aloee'
    Invoke-TestClick $ui.Save
    $stored = Read-FlowwriteWords $profilePath
    if ($stored.Pairs.ContainsKey('aslo') -or $stored.Pairs.aloee -ne 'aloe' -or $stored.Pairs.Count -ne 4) { throw 'Rename failed.' }
    Invoke-TestPencil 'aloee'
    Export-TestPreview 'edit.png'
    $editHeight = $form.ActualHeight
    Invoke-TestClick $ui.Remove
    Export-TestPreview 'delete.png'
    if ([Math]::Abs($form.ActualHeight - $editHeight) -gt 0.1) { throw 'Confirming a deletion shifted the window.' }
    if (!$ui.DeletePanel.IsVisible -or $ui.SavedCard.IsEnabled) { throw 'Delete was not confirmed.' }
    Invoke-TestClick $ui.CancelDelete
    if ($ui.ToBox.Text -ne 'aloe' -or (Read-FlowwriteWords $profilePath).Pairs.aloee -ne 'aloe') { throw 'Delete cancellation failed.' }
    Invoke-TestClick $ui.Remove
    Invoke-TestClick $ui.ConfirmDelete
    if ((Read-FlowwriteWords $profilePath).Pairs.ContainsKey('aloee') -or $ui.WordCount.Text -ne '3') { throw 'Delete did not persist.' }
    $ui.FromBox.Text = 'gonna'
    Invoke-TestClick $ui.Keep
    if (!(Read-FlowwriteWords $profilePath).Keep.ContainsKey('gonna')) { throw 'Keep spelling failed.' }
    Invoke-TestPencil 'gonna'
    if ($ui.ToBox.Text) { throw 'Keep spelling was loaded as a replacement.' }
    $ui.ToBox.Text = 'going'
    Invoke-TestClick $ui.Save
    if ((Read-FlowwriteWords $profilePath).Pairs.gonna -ne 'going') { throw 'Keep to correction failed.' }
    Invoke-TestPencil 'gonna'
    Invoke-TestClick $ui.Keep
    if (!(Read-FlowwriteWords $profilePath).Keep.ContainsKey('gonna')) { throw 'Correction to keep failed.' }
    Invoke-TestPencil 'gonna'
    Invoke-TestClick $ui.Remove
    Invoke-TestClick $ui.ConfirmDelete
    if ((Read-FlowwriteWords $profilePath).Keep.Count -ne 0) { throw 'Delete kept spelling failed.' }

    $before = [IO.File]::ReadAllText($profilePath)
    foreach ($pair in @(' test','aslo ','bad! bad','same same','teh ten',(('a' * 41) + ' a'))) {
        $ui.FromBox.Text, $ui.ToBox.Text = $pair.Split(' ')
        Invoke-TestClick $ui.Save
        if (!$ui.Status.IsVisible -or $ui.Status.Foreground.Color.R -ne 160 -or [IO.File]::ReadAllText($profilePath) -cne $before) {
            throw 'An invalid or duplicate correction was accepted.'
        }
    }
    Invoke-TestPencil 'teh'
    $ui.FromBox.Text = 'freind'
    Invoke-TestClick $ui.Save
    if (!$ui.EditActions.IsVisible -or [IO.File]::ReadAllText($profilePath) -cne $before) { throw 'A conflicting rename changed an existing entry.' }
    Invoke-TestClick $ui.CancelEdit
    Invoke-TestPencil 'teh'
    $null = Update-FlowwriteWords -Action Save -From 'teh' -To 'ten' -Path $profilePath
    Invoke-TestClick $ui.Remove
    Invoke-TestClick $ui.ConfirmDelete
    if ((Read-FlowwriteWords $profilePath).Pairs.teh -ne 'ten' -or !$ui.Status.IsVisible) { throw 'Stale deletion was accepted.' }
    Invoke-TestClick $ui.CancelEdit
    Invoke-TestClick $ui.Toggle
    if ($ui.SavedContent.IsVisible -or $form.ActualHeight -gt $collapsedHeight) { throw 'The list did not collapse.' }
    $null = Update-FlowwriteWords -Action Save -From 'thims' -To 'this' -Path $profilePath
    Invoke-TestClick $ui.Toggle
    if ($ui.WordCount.Text -ne '4' -or !$ui.Import.IsVisible) { throw 'The saved list did not reload.' }
    $backupPath = Join-Path $testFolder 'test.json'
    [IO.File]::WriteAllText($backupPath,'{"version":1,"keep":["gonna"],"pairs":{"teh":"the","aslo":"also","gi":"go","ust":"just"}}')
    Import-Words $backupPath
    $form.UpdateLayout()
    $stored = Read-FlowwriteWords $profilePath
    Export-TestPreview 'scroll.png'
    if ($ui.WordCount.Text -ne '8' -or $stored.Pairs.teh -ne 'ten' -or !$stored.Keep.gonna) { throw 'Backup import or conflict handling failed.' }
    Invoke-TestPencil 'yonug'
    Invoke-TestClick $ui.CancelEdit
    Invoke-TestClick $ui.Autocorrect
    if (!(Read-FlowwriteAutocorrect -KeyPath $settingsKey) -or $ui.SwitchText.Text -ne 'On' -or
        ![IO.File]::ReadAllLines($testList).Contains('teh|ten')) { throw 'Switch resume failed.' }
    $script:testRegistered = $true
    Show-AutocorrectState
    if ($ui.SwitchText.Text -ne 'On' -or $ui.SetupNote.IsVisible -or [IO.File]::Exists($testList)) { throw 'Keyboard registration status did not refresh.' }
    Set-FlowwriteAutocorrect -Enabled $false -KeyPath $settingsKey
    Show-AutocorrectState
    if ($ui.Autocorrect.IsChecked -or $ui.SwitchText.Text -ne 'Off' -or (Read-FlowwriteWords $profilePath).Pairs.Count -ne 7) { throw 'Switch and words are not independent.' }
    foreach ($word in 'keys','count') {
        $ui.FromBox.Text = $word
        Invoke-TestClick $ui.Keep
    }
    Sync-SavedWords
    if ($ui.WordCount.Text -ne '10') { throw 'Some saved spellings are missing after a reload.' }
    foreach ($word in 'teh','aslo','freind','thims','yonug','gi','ust','gonna','keys','count') {
        Invoke-TestPencil $word
        Invoke-TestClick $ui.Remove
        Invoke-TestClick $ui.ConfirmDelete
    }
    if ($ui.WordCount.Text -ne '0' -or !$ui.Empty.IsVisible -or [IO.File]::ReadAllText($profilePath) -ne '') { throw 'Deleting the last word failed.' }
    $ui.FromBox.Text = 'ive'
    $ui.ToBox.Text = "I$([char]0x2019)ve"
    Invoke-TestClick $ui.Save
    Sync-SavedWords
    if ((Read-FlowwriteWords $profilePath).Pairs.ive -cne "i've" -or $ui.WordCount.Text -ne '1') { throw 'Saving after the last removal failed.' }
    $ui.FromBox.Text = 'thims'
    $ui.ToBox.Text = 'this'
    Invoke-TestKey $ui.ToBox Return
    if ((Read-FlowwriteWords $profilePath).Pairs.thims -ne 'this') { throw 'Enter did not save a correction.' }
    $ui.WordsList.SelectedIndex = 1
    Invoke-TestKey $ui.WordsList Return
    if (!$ui.EditActions.IsVisible -or $ui.FromBox.Text -ne 'thims') { throw 'Keyboard editing failed.' }
    Invoke-TestKey $ui.ToBox Escape
    if ($ui.EditActions.IsVisible) { throw 'Escape did not leave edit mode.' }
    $ui.WordsList.SelectedIndex = 1
    Invoke-TestKey $ui.WordsList Delete
    if (!$ui.DeletePanel.IsVisible) { throw 'Keyboard deletion skipped confirmation.' }
    Invoke-TestKey $ui.CancelDelete Escape
    if ($ui.DeletePanel.IsVisible -or (Read-FlowwriteWords $profilePath).Pairs.thims -ne 'this') { throw 'Escape did not cancel deletion.' }
}

$frame = [Windows.Threading.DispatcherFrame]::new()
$form.Add_Closed({ $frame.Continue = $false })
if ($SelfTest) {
    $form.ShowActivated = $false
    $form.Opacity = 0
    $form.Add_ContentRendered({
        if ($state.TestRan) { return }
        $state.TestRan = $true
        try { Test-WordManager }
        catch { $script:testFailure = "$($_.Exception.Message) $($_.ScriptStackTrace)" }
        finally { $form.Close() }
    })
}
try {
    try { Initialize-FlowwriteAutocorrect -KeyPath $settingsKey }
    catch { Set-Status 'Could not initialize autocorrect settings.' $true }
    Show-AutocorrectState
    Sync-SavedWords
    $state.Expanded = $ui.WordsList.Items.Count -gt 0
    Update-SavedWordsToggle
    $form.Show()
    $state.Started = $true
    [void]$ui.FromBox.Focus()
    [Windows.Threading.Dispatcher]::PushFrame($frame)
} finally {
    if ($SelfTest) { [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($settingsKey, $false) }
}
if ($SelfTest) {
    if ($script:testFailure) { throw $script:testFailure }
    if (!$state.TestRan) { throw 'The test window did not finish loading.' }
    Write-Output "Desktop manager UI tests passed: $testFolder"
}
