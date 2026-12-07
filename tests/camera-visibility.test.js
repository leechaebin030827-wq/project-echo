import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CameraVisibility, nearestOrbitAngle, collectCameraObstacles } from '../src/camera/CameraVisibility.js';
import { PointerInteractionController } from '../src/interaction/PointerInteractionController.js';
import { CinematicCameraController } from '../src/camera/CinematicCameraController.js';
import { CharacterPicker } from '../src/interaction/CharacterPicker.js';
import { InteractiveObjectPicker } from '../src/interaction/InteractiveObjectPicker.js';
import { EXPERIENCE_STATES } from '../src/config.js';

const v = (x,y,z) => new THREE.Vector3(x,y,z);
const box = (min,max) => new THREE.Box3(v(...min),v(...max));

test('South Africa shares the Nevada and Hamina orbit distance and keeps moving', () => {
  const poses = ['NevadaWorld', 'HaminaWorld', 'SouthAfricaWorld'].map(name => {
    const root = new THREE.Group(); root.name = name;
    const echo = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5)); echo.position.y = 2.5; root.add(echo);
    root.updateMatrixWorld(true);
    const echoBox = new THREE.Box3().setFromObject(echo);
    const world = { root, echo, echoBox, echoCenter: v(0, 2.5, 0), echoSize: v(5,5,5),
      echoSphere: echoBox.getBoundingSphere(new THREE.Sphere()),
      bounds: box([-95,0,-150],[95,22,70]), size: v(190,22,220), walkableRoots: [] };
    const controller = new CinematicCameraController(new THREE.PerspectiveCamera(), {});
    controller.configure(world); controller.startEchoOrbit(); controller.update(.1);
    const before = controller.camera.position.clone(); controller.update(.1);
    assert.ok(before.distanceTo(controller.camera.position) > .01);
    return [controller.nearRadius, controller.nearHeight];
  });
  assert.deepEqual(poses[2], poses[0]); assert.deepEqual(poses[2], poses[1]);
});

test('a building crossing an orbit is excluded for a full body-width view', () => {
  const visibility = new CameraVisibility([box([6,0,-6],[16,14,6])]);
  const center = v(0,3,0), size = v(5,5,5);
  const arc = visibility.planOrbit(center,size,23,10);
  assert.ok(arc && arc.half > 0.5 && arc.half < Math.PI);
  for (let i=0;i<=2000;i++) {
    const angle = arc.center + Math.sin(i/100) * arc.half;
    const camera = v(Math.cos(angle)*23,10,Math.sin(angle)*23);
    for (const side of [-0.38,0,0.38]) {
      assert.ok(visibility.clear(camera,v(-Math.sin(angle)*5*side,2.1,Math.cos(angle)*5*side),0.4));
    }
  }
  const returnAngle = nearestOrbitAngle(0,arc);
  assert.ok(Math.abs(returnAngle-arc.center)<=arc.half+1e-10);
});

test('an unobstructed world retains the complete orbit', () => {
  assert.equal(new CameraVisibility().planOrbit(v(0,3,0),v(5,5,5),23,10),null);
});

test('camera clearance begins before a wall and clears its interior', () => {
  const visibility = new CameraVisibility([box([5,0,-2],[10,6,2])]);
  const before = v(3,2,0), inside = v(7,2,0), after = v(14,2,0);
  visibility.clearCamera(before); visibility.clearCamera(inside); visibility.clearCamera(after);
  assert.ok(before.y>2 && before.y<6.8);
  assert.equal(inside.y,6.8);
  assert.equal(after.y,2);
});

test('ground, invisible click volumes and ECHO are not camera obstacles', () => {
  const root = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.BoxGeometry(100,1,100));
  const echo = new THREE.Mesh(new THREE.BoxGeometry(4,4,4)); echo.position.y=3;
  const marker = new THREE.Mesh(new THREE.BoxGeometry(15,15,15)); marker.name='Tower_Click';
  const wall = new THREE.Mesh(new THREE.BoxGeometry(3,6,3)); wall.position.set(10,3,0);
  root.add(ground,echo,marker,wall);
  const world = {root,echo,walkableRoots:[ground],size:v(100,20,100),echoBox:new THREE.Box3().setFromObject(echo)};
  assert.equal(collectCameraObstacles(world).length,1);
});

test('the orbit keeps moving during a held pointer and cancellation releases pointer state', () => {
  const controller = new CinematicCameraController(new THREE.PerspectiveCamera(),{});
  controller.echoCenter.set(0,3,0); controller.echoSize.set(4,4,4);
  controller.nearRadius=23; controller.nearHeight=10; controller.orbitTargetHeightRatio=0.08;
  controller.state=EXPERIENCE_STATES.ECHO_ORBIT;
  const canvas = { addEventListener(){}, removeEventListener(){},setPointerCapture(){},hasPointerCapture(){return false;} };
  const pointer = new PointerInteractionController({canvas,cameraController:controller,
    picker:{pick:()=>({id:'npc'}),lastHitDistance:3}});
  pointer.handlePointerDown({button:0,isPrimary:true,pointerId:1,clientX:100,clientY:100});
  const angle=controller.angle;
  controller.update(0.2); assert.ok(controller.angle>angle);
  const heldAngle=controller.angle;
  pointer.handlePointerCancel({pointerId:1}); controller.update(0.2);
  assert.ok(controller.angle>heldAngle); assert.equal(controller.pointerHeld,false);
});

test('empty space returns from a character without needing to hit its moving body', () => {
  let returned=0;
  const controller={state:EXPERIENCE_STATES.CHARACTER_FOCUS};
  const canvas={addEventListener(){},removeEventListener(){},setPointerCapture(){},hasPointerCapture(){return false;}};
  const pointer=new PointerInteractionController({canvas,cameraController:controller,picker:{pick:()=>null},
    onInteractiveBackground:()=>returned++});
  const event={button:0,isPrimary:true,pointerId:1,clientX:10,clientY:10};
  pointer.handlePointerDown(event); pointer.handlePointerUp(event);
  assert.equal(returned,1); assert.equal(controller.pointerHeld,false);
});

test('a protruding click marker ranks at the visible building, behind a nearer subject', () => {
  const camera=new THREE.OrthographicCamera(-5,5,5,-5,0.1,100);
  camera.position.set(0,0,10); camera.lookAt(0,0,0);
  const region={name:'Data Center',pickBounds:box([-2,-2,-1],[2,2,8]),bounds:box([-1,-1,-1],[1,1,0])};
  const picker=new InteractiveObjectPicker({getBoundingClientRect:()=>({left:0,top:0,width:200,height:200})},camera,()=>[region]);
  assert.equal(picker.pick(100,100,false),region);
  assert.equal(picker.lastHitDistance,10);
});


test('characters behind solid scenery cannot steal a click through the wall', () => {
  const camera = new THREE.OrthographicCamera(-5,5,5,-5,0.1,100);
  camera.position.set(0,0,10); camera.lookAt(0,0,0);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1,2,1));
  body.userData.entityId='npc'; body.updateMatrixWorld(true);
  const entity={id:'npc',root:body};
  const picker=new CharacterPicker({getBoundingClientRect:()=>({left:0,top:0,width:200,height:200})},
    camera,{entities:[entity],pickTargets:[body],byId:new Map([['npc',entity]])});
  assert.equal(picker.pick(100,100,false),entity);
  const visibility=new CameraVisibility([box([-2,-2,4],[2,2,5])]);
  picker.isVisible=(from,to)=>visibility.clear(from,to);
  assert.equal(picker.pick(100,100,false),null);
  assert.equal(picker.lastHitDistance,Infinity);
});


test('character focus finds a clear angle instead of placing the camera in a wall', () => {
  const camera=new THREE.PerspectiveCamera(); camera.position.set(0,2,10);
  const controller=new CinematicCameraController(camera,{});
  controller.visibility=new CameraVisibility([box([1,0,-0.8],[5,4,0.8])]);
  const entity={height:2,getHeadWorldPosition:(out)=>out.set(0,1.7,0),
    getHeadDirection:(out)=>out.set(1,0,0)};
  const pose=controller.getFocusPose(entity);
  assert.ok(controller.visibility.clear(pose.position,pose.target,0.25));
  assert.ok(pose.position.distanceTo(pose.target)>1.5);
});
